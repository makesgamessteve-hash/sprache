import { z } from 'zod'
import { db } from './db'
import { eventsFromV1, replay } from './history'
import { LANGUAGES } from './languages'
import type { Deletion, Language, Page, TextDoc, Word, WordEvent } from './types'

const count = z.number().int().nonnegative()
const time = z.number().nonnegative()

const language = z.object({
  code: z.string().refine((c) => LANGUAGES.some((l) => l.code === c), 'unknown language'),
  translateInto: z.string(),
  startLevel: z.number().int().min(0).max(6),
  showReading: z.boolean(),
  addedAt: time,
})
const text = z.object({
  id: z.string().min(1),
  lang: z.string(),
  title: z.string(),
  body: z.string(),
  breaks: z.array(count).min(1),
  currentPage: count,
  addedAt: time,
  updatedAt: time,
})
const page = z.object({
  id: z.string().min(1),
  textId: z.string(),
  lang: z.string(),
  number: count,
  tokens: z.array(
    z.object({ p: count, n: count, l: z.string(), r: z.string().optional(), x: z.boolean().optional() }),
  ),
  explained: z.boolean(),
})
const example = z.object({ sentence: z.string(), surface: z.string(), textId: z.string() })
const word = z.object({
  id: z.string().min(1),
  lang: z.string(),
  lemma: z.string(),
  display: z.string(),
  status: z.enum(['new', 'learning', 'known', 'ignored']),
  meaning: z.string(),
  pos: z.string(),
  reading: z.string(),
  example: example.optional(),
  card: z
    .object({
      due: time, stability: z.number(), difficulty: z.number(), elapsed_days: z.number(),
      scheduled_days: z.number(), learning_steps: count, reps: count, lapses: count,
      state: z.number().int().min(0).max(3), last_review: time.optional(),
    })
    .optional(),
  createdAt: time,
  updatedAt: time,
})
const review = z.object({ id: z.string().min(1), wordId: z.string(), at: time, rating: z.number().int().min(1).max(4) })

const status = z.enum(['new', 'learning', 'known', 'ignored'])
const change = z.discriminatedUnion('type', [
  z.object({ type: z.literal('snapshot'), word }),
  z.object({ type: z.literal('explained'), display: z.string(), meaning: z.string(), pos: z.string(), reading: z.string() }),
  z.object({
    type: z.literal('edited'),
    fields: z.object({ display: z.string().optional(), meaning: z.string().optional(), reading: z.string().optional() }),
  }),
  z.object({ type: z.literal('status'), status, example: example.optional(), by: z.enum(['level', 'page', 'undo']).optional() }),
  z.object({ type: z.literal('answer'), rating: z.number().int().min(1).max(4) }),
])
const event = z
  .object({ id: z.string().min(1), at: time, device: z.string(), wordId: z.string().min(1), lang: z.string(), lemma: z.string(), change })
  .refine((e) => e.change.type !== 'snapshot' || e.change.word.id === e.wordId, 'snapshot of another word')

const shared = { app: z.literal('sprache'), exportedAt: time, languages: z.array(language), texts: z.array(text), pages: z.array(page) }
const formats = {
  1: z.object({ ...shared, format: z.literal(1), words: z.array(word), reviews: z.array(review) }),
  2: z.object({
    ...shared,
    format: z.literal(2),
    events: z.array(event),
    deletions: z.array(z.object({ id: z.string().min(1), at: time })),
  }),
}

/** Words are not included: they follow from the events. */
export interface Backup {
  app: 'sprache'
  format: 2
  exportedAt: number
  languages: Language[]
  texts: TextDoc[]
  pages: Page[]
  events: WordEvent[]
  deletions: Deletion[]
}

const STORES = ['languages', 'texts', 'pages', 'words', 'events', 'deletions'] as const

/** Everything except settings and API keys. */
export async function createBackup(): Promise<Backup> {
  const tx = (await db()).transaction(STORES)
  const [languages, texts, pages, events, deletions] = await Promise.all([
    tx.objectStore('languages').getAll(),
    tx.objectStore('texts').getAll(),
    tx.objectStore('pages').getAll(),
    tx.objectStore('events').getAll(),
    tx.objectStore('deletions').getAll(),
  ])
  return { app: 'sprache', format: 2, exportedAt: Date.now(), languages, texts, pages, events, deletions }
}

/** Reads a backup of any version and returns it in the current format. */
export function parseBackup(json: string): Backup {
  let data: { app?: unknown; format?: unknown } | null
  try {
    data = JSON.parse(json)
  } catch {
    throw new Error('This file is not a Sprache backup, or it is damaged.')
  }
  if (data?.app !== 'sprache') throw new Error('This file is not a Sprache backup.')
  if (typeof data.format === 'number' && data.format > 2) throw new Error('This backup was made by a newer version of the app.')
  const result = (data.format === 1 ? formats[1] : formats[2]).safeParse(data)
  if (!result.success) {
    throw new Error(`This backup is damaged (${result.error.issues[0]?.path.join('.')}). Nothing was changed.`)
  }
  if (result.data.format === 2) return result.data as Backup
  const { words, reviews, ...rest } = result.data
  return { ...rest, format: 2, events: eventsFromV1(words as Word[], reviews), deletions: [] } as Backup
}

/** Texts in the backup that were deleted on this device since. */
export async function deletedHere(backup: Backup): Promise<TextDoc[]> {
  const mine = new Map((await (await db()).getAll('deletions')).map((x) => [x.id, x.at]))
  return backup.texts.filter((t) => (mine.get(t.id) ?? -1) >= t.updatedAt)
}

/**
 * "merge" joins both histories: nothing that was learned on either side is
 * lost. "replace" removes what is on the device first. Texts deleted here stay
 * deleted when merging, unless `bringBack` is set.
 * Runs in one transaction: it either works completely or changes nothing.
 */
export async function restoreBackup(backup: Backup, mode: 'merge' | 'replace', bringBack = false) {
  const tx = (await db()).transaction(STORES, 'readwrite')
  const store = {
    languages: tx.objectStore('languages'),
    texts: tx.objectStore('texts'),
    pages: tx.objectStore('pages'),
    words: tx.objectStore('words'),
    events: tx.objectStore('events'),
    deletions: tx.objectStore('deletions'),
  }
  try {
    if (mode === 'replace') for (const s of Object.values(store)) await s.clear()

    for (const l of backup.languages) if (!(await store.languages.get(l.code))) await store.languages.put(l)

    for (const t of backup.texts) {
      const mine = await store.texts.get(t.id)
      const deleted = await store.deletions.get(t.id)
      if (deleted && deleted.at >= t.updatedAt) {
        // Being newer than the deletion is what keeps the text from now on.
        if (bringBack) await store.texts.put({ ...t, updatedAt: Math.max(Date.now(), deleted.at + 1) })
      } else if (!mine || mine.updatedAt < t.updatedAt) await store.texts.put(t)
    }
    for (const p of backup.pages) {
      const mine = await store.pages.get(p.id)
      if (!mine || (!mine.explained && p.explained)) await store.pages.put(p)
    }
    for (const x of backup.deletions) {
      const mine = await store.deletions.get(x.id)
      if (!mine || mine.at < x.at) await store.deletions.put(x)
    }
    // A deletion counts unless the text was used again afterwards.
    for (const x of await store.deletions.getAll()) {
      const mine = await store.texts.get(x.id)
      if (mine && x.at >= mine.updatedAt) await store.texts.delete(x.id)
    }
    const texts = new Set(await store.texts.getAllKeys())
    for (const p of await store.pages.getAll()) if (!texts.has(p.textId)) await store.pages.delete(p.id)

    const known = new Set(await store.events.getAllKeys())
    const added = backup.events.filter((e) => !known.has(e.id))
    // Written together and read back once: one by one takes many seconds for large word lists.
    // A failed write aborts the transaction, which `tx.done` reports.
    for (const e of added) store.events.put(e).catch(() => {})
    const affected = new Map<string, WordEvent[]>(added.map((e) => [e.wordId, []]))
    for (const e of await store.events.getAll()) affected.get(e.wordId)?.push(e)
    for (const events of affected.values()) store.words.put(replay(events)!).catch(() => {})
    await tx.done
  } catch (error) {
    try {
      tx.abort()
    } catch {
      // Already aborted by the failure itself.
    }
    await tx.done.catch(() => {})
    throw error
  }
}

/** Uses the share sheet on phones (where downloads get lost), a download elsewhere. */
export async function deliverBackup(backup: Backup): Promise<boolean> {
  const name = `sprache-${new Date(backup.exportedAt).toISOString().slice(0, 10)}.json`
  const file = new File([JSON.stringify(backup)], name, { type: 'application/json' })
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return true
    } catch (error) {
      if ((error as Error).name === 'AbortError') return false
    }
  }
  const url = URL.createObjectURL(file)
  const link = Object.assign(document.createElement('a'), { href: url, download: name })
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
  return true
}
