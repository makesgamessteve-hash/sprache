import { SvelteMap } from 'svelte/reactivity'
import { analysePage, ClaudeError, explainWords, type Access } from './claude'
import * as storage from './db'
import { languageName } from './languages'
import { newCard, rate } from './schedule'
import { pageText, placeTokens, sentenceAt, wordId } from './text'
import type { Example, Language, Page, Settings, Status, TextDoc, Token, Word } from './types'

class Store {
  ready = $state(false)
  settings = $state<Settings>({ ...storage.DEFAULTS })
  key = $state('')
  languages = $state.raw<Language[]>([])
  texts = $state.raw<TextDoc[]>([])
  /** Words of the active language, by id. */
  words = new SvelteMap<string, Word>()
  notice = $state<{ text: string; undo?: () => void } | null>(null)

  language = $derived(this.languages.find((l) => l.code === this.settings.activeLang))
  canAsk = $derived(!!this.key && !!this.settings.model)
}
export const store = new Store()

let noticeTimer: ReturnType<typeof setTimeout>
export function notify(text: string, undo?: () => void) {
  store.notice = { text, undo }
  clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => (store.notice = null), undo ? 8000 : 4000)
}

export async function loadAll() {
  const d = await storage.db()
  store.settings = await storage.loadSettings()
  store.key = await storage.loadKey()
  store.languages = (await d.getAll('languages')).sort((a, b) =>
    languageName(a.code).localeCompare(languageName(b.code)),
  )
  if (!store.language) store.settings.activeLang = store.languages[0]?.code ?? ''
  await loadLanguage()
  store.ready = true
}

async function loadLanguage() {
  const d = await storage.db()
  const lang = store.settings.activeLang
  store.words.clear()
  for (const w of await d.getAllFromIndex('words', 'lang', lang)) store.words.set(w.id, w)
  store.texts = (await d.getAllFromIndex('texts', 'lang', lang)).sort((a, b) => b.updatedAt - a.updatedAt)
}

export async function changeSettings(change: Partial<Settings>) {
  Object.assign(store.settings, change)
  await storage.saveSettings($state.snapshot(store.settings))
}

export async function switchLanguage(code: string) {
  await changeSettings({ activeLang: code })
  await loadLanguage()
}

export async function saveLanguage(language: Language) {
  await (await storage.db()).put('languages', language)
  store.languages = [...store.languages.filter((l) => l.code !== language.code), language].sort((a, b) =>
    languageName(a.code).localeCompare(languageName(b.code)),
  )
  await switchLanguage(language.code)
}

export async function setKey(key: string) {
  await storage.saveKey(key)
  store.key = key
}

export function access(): Access {
  if (!store.key || !store.settings.model) throw new ClaudeError('Add your Claude API key in Settings first.')
  return {
    key: store.key,
    model: store.settings.model,
    onCost: (dollars) => void changeSettings({ spent: store.settings.spent + dollars }),
  }
}

// --- Texts -----------------------------------------------------------------

export async function saveText(text: TextDoc) {
  await (await storage.db()).put('texts', text)
  store.texts = [text, ...store.texts.filter((t) => t.id !== text.id)].sort((a, b) => b.updatedAt - a.updatedAt)
}

export async function removeText(id: string) {
  await storage.deleteText(id)
  store.texts = store.texts.filter((t) => t.id !== id)
}

export async function loadPages(textId: string): Promise<Page[]> {
  return (await storage.db()).getAllFromIndex('pages', 'textId', textId)
}

// --- Words -----------------------------------------------------------------

/** Stores words. They may belong to a language that is no longer the active one. */
async function putWords(words: Word[]) {
  const tx = (await storage.db()).transaction('words', 'readwrite')
  for (const w of words) tx.store.put(w)
  await tx.done
  for (const w of words) if (w.lang === store.settings.activeLang) store.words.set(w.id, w)
}

export function blankWord(lang: string, lemma: string): Word {
  const now = Date.now()
  return {
    id: wordId(lang, lemma), lang, lemma, display: lemma, status: 'new',
    meaning: '', pos: '', reading: '', createdAt: now, updatedAt: now,
  }
}

export function statusOf(token: Token, lang: string): Status {
  return store.words.get(wordId(lang, token.l))?.status ?? (token.x ? 'ignored' : 'new')
}

export async function setStatus(word: Word, status: Status, example?: Example): Promise<Word> {
  const next: Word = { ...word, status, updatedAt: Date.now() }
  if (example && !next.example) next.example = example
  // Starting again after forgetting a word also starts its schedule again.
  if (status === 'learning' && (word.status !== 'learning' || !word.card)) next.card = newCard()
  await putWords([next])
  return next
}

export async function editWord(word: Word, change: Partial<Word>): Promise<Word> {
  const next = { ...word, ...change, updatedAt: Date.now() }
  await putWords([next])
  return next
}

/** Marks words as known and returns a function that undoes it. */
export async function markKnown(tokens: Token[], lang: string): Promise<{ count: number; undo: () => void }> {
  const before = new Map<string, Word>()
  for (const t of tokens) {
    if (statusOf(t, lang) !== 'new') continue
    const word = store.words.get(wordId(lang, t.l)) ?? blankWord(lang, t.l)
    before.set(word.id, word)
  }
  const now = Date.now()
  await putWords([...before.values()].map((w) => ({ ...w, status: 'known' as const, updatedAt: now })))
  return {
    count: before.size,
    undo: () => void putWords([...before.values()].map((w) => ({ ...w, updatedAt: Date.now() }))),
  }
}

export async function reviewWord(word: Word, rating: number): Promise<Word> {
  const now = Date.now()
  const { card, known } = rate(word.card ?? newCard(now), rating, now)
  const next: Word = { ...word, card, status: known ? 'known' : 'learning', updatedAt: now }
  await putWords([next])
  await (await storage.db()).put('reviews', { id: crypto.randomUUID(), wordId: word.id, at: now, rating })
  return next
}

// --- Preparing pages with Claude --------------------------------------------

const running = new Map<string, Promise<Page>>()

/** Prepares one page, or returns it if that has already been done. */
export function preparePage(text: TextDoc, number: number, again = false): Promise<Page> {
  const id = `${text.id}:${number}`
  const current = running.get(id)
  if (current) return current
  const job = prepare(text, number, again).finally(() => running.delete(id))
  running.set(id, job)
  return job
}

async function prepare(text: TextDoc, number: number, again: boolean): Promise<Page> {
  const d = await storage.db()
  const id = `${text.id}:${number}`
  const content = pageText(text.body, text.breaks, number)
  const language = (await d.get('languages', text.lang))!
  let page = again ? undefined : await d.get('pages', id)
  if (page?.explained) return page

  const save = async (next: Page) => {
    page = next
    // The text may have been deleted while Claude was working on it.
    const tx = d.transaction(['texts', 'pages'], 'readwrite')
    if (await tx.objectStore('texts').getKey(text.id)) await tx.objectStore('pages').put(next)
    await tx.done
  }

  if (!page) {
    const raw = await analysePage(access(), language, content)
    const tokens = placeTokens(content, raw, text.lang)
    await save({ id, textId: text.id, lang: text.lang, number, tokens, explained: false })
    if (language.startLevel) {
      const easy = new Map<string, Word>()
      for (const r of raw) {
        const lemma = (r.l.trim() || r.s.trim()).normalize('NFC')
        if (lemma === '*' || !r.v || r.v > language.startLevel) continue
        const word = blankWord(text.lang, lemma)
        if (!(await d.getKey('words', word.id))) easy.set(word.id, { ...word, status: 'known' })
      }
      await putWords([...easy.values()])
    }
  }

  const open = new Map<string, { lemma: string; surface: string }>()
  for (const t of page!.tokens) {
    const wid = wordId(text.lang, t.l)
    if (t.x || open.has(wid)) continue
    const word = await d.get('words', wid)
    if (!word || (!word.meaning && (word.status === 'new' || word.status === 'learning'))) {
      open.set(wid, { lemma: t.l, surface: content.slice(t.p, t.p + t.n) })
    }
  }
  const list = [...open.values()]
  for (let i = 0; i < list.length; i += 60) {
    await explain(language, content, list.slice(i, i + 60))
  }
  await save({ ...page!, explained: true })
  return page!
}

async function explain(language: Language, content: string, list: { lemma: string; surface: string }[]) {
  const found = await explainWords(access(), language, content, list)
  const d = await storage.db()
  const updates: Word[] = []
  for (const [lemma, e] of found) {
    // Read again: the learner may have changed the word in the meantime.
    const word = (await d.get('words', wordId(language.code, lemma))) ?? blankWord(language.code, lemma)
    if (!word.meaning) updates.push({ ...word, ...e, updatedAt: Date.now() })
  }
  await putWords(updates)
}

/** Looks up a single word, for example one that was known and is now forgotten. */
export async function lookUp(word: Word, sentence: string, surface: string): Promise<Word> {
  const language = store.languages.find((l) => l.code === word.lang)!
  await explain(language, sentence, [{ lemma: word.lemma, surface }])
  const found = await (await storage.db()).get('words', word.id)
  if (!found?.meaning) throw new ClaudeError('Claude found no meaning for this word.')
  return found
}

export function exampleFor(text: TextDoc, content: string, token: Token): Example {
  return {
    sentence: sentenceAt(content, token.p, text.lang),
    surface: content.slice(token.p, token.p + token.n),
    textId: text.id,
  }
}
