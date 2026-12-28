import { openDB, type DBSchema, type IDBPDatabase, type IDBPTransaction } from 'idb'
import { applyEvent, eventsFromV1, makeEvent } from './history'
import type { Deletion, Language, Page, Review, Secrets, Settings, TextDoc, Word, WordChange, WordEvent } from './types'

export interface Schema extends DBSchema {
  languages: { key: string; value: Language }
  texts: { key: string; value: TextDoc; indexes: { lang: string } }
  pages: { key: string; value: Page; indexes: { textId: string } }
  words: { key: string; value: Word; indexes: { lang: string } }
  events: { key: string; value: WordEvent; indexes: { wordId: string } }
  deletions: { key: string; value: Deletion }
  meta: { key: string; value: Settings | Secrets | string }
}

let connection: Promise<IDBPDatabase<Schema>> | undefined

/** Set by the app to tell the learner when another tab is in the way. */
export const onBlocked = { call: () => {} }

export function db() {
  connection ??= openDB<Schema>('sprache', 2, {
    // Everything here is one transaction: if any part fails, version 1 stays as it was.
    async upgrade(d, from, _to, tx) {
      if (from < 1) {
        d.createObjectStore('languages', { keyPath: 'code' })
        d.createObjectStore('texts', { keyPath: 'id' }).createIndex('lang', 'lang')
        d.createObjectStore('pages', { keyPath: 'id' }).createIndex('textId', 'textId')
        d.createObjectStore('words', { keyPath: 'id' }).createIndex('lang', 'lang')
        d.createObjectStore('meta')
      }
      if (from < 2) {
        const events = d.createObjectStore('events', { keyPath: 'id' })
        events.createIndex('wordId', 'wordId')
        d.createObjectStore('deletions', { keyPath: 'id' })
        if (from === 1) {
          // "reviews" exists only in version 1 and is therefore not part of the schema.
          const old = tx as unknown as IDBPTransaction<unknown, string[], 'versionchange'>
          const words = await tx.objectStore('words').getAll()
          const reviews = (await old.objectStore('reviews').getAll()) as Review[]
          for (const event of eventsFromV1(words, reviews)) {
            events.put(event)
            if (event.change.type === 'snapshot') tx.objectStore('words').put(event.change.word)
          }
          ;(d as unknown as IDBPDatabase).deleteObjectStore('reviews')
        }
      }
    },
    blocked: () => onBlocked.call(),
    // A newer version of the app wants to upgrade the data in another tab.
    blocking: (_from, _to, event) => {
      ;(event.target as IDBDatabase).close()
      location.reload()
    },
  })
  return connection
}

export const DEFAULTS: Settings = { model: '', activeLang: '', fontSize: 20, lastBackup: 0, spent: 0 }

export async function loadSettings(): Promise<Settings> {
  return { ...DEFAULTS, ...((await (await db()).get('meta', 'settings')) as Settings | undefined) }
}
export async function saveSettings(settings: Settings) {
  await (await db()).put('meta', settings, 'settings')
}
export async function loadKey(): Promise<string> {
  return ((await (await db()).get('meta', 'secrets')) as Secrets | undefined)?.anthropicKey ?? ''
}
export async function saveKey(anthropicKey: string) {
  const d = await db()
  if (anthropicKey) await d.put('meta', { anthropicKey }, 'secrets')
  else await d.delete('meta', 'secrets')
}

/** A random name for this browser, so that events can be told apart later. */
export async function deviceId(): Promise<string> {
  const tx = (await db()).transaction('meta', 'readwrite')
  let id = (await tx.store.get('device')) as string | undefined
  if (!id) await tx.store.put((id = crypto.randomUUID()), 'device')
  await tx.done
  return id
}

export interface Draft {
  word: Pick<Word, 'id' | 'lang' | 'lemma'>
  change: WordChange
  /** Leaves the word alone unless this is true for what is stored right now. */
  when?: (stored: Word | undefined) => boolean
}

/** The only way to change words: writes the event and its result together. */
export async function record(drafts: Draft[]): Promise<Word[]> {
  if (!drafts.length) return []
  const device = await deviceId()
  const tx = (await db()).transaction(['words', 'events'], 'readwrite')
  const words = tx.objectStore('words')
  const changed: Word[] = []
  for (const { word, change, when } of drafts) {
    const stored = await words.get(word.id)
    if (when && !when(stored)) continue
    // Never earlier than the last event, even if the clock was set back.
    const at = Math.max(Date.now(), (stored?.updatedAt ?? 0) + 1)
    const event = makeEvent(word, change, at, device)
    const next = applyEvent(stored, event)
    // A failed write aborts the transaction, which `tx.done` reports.
    tx.objectStore('events').put(event).catch(() => {})
    words.put(next).catch(() => {})
    changed.push(next)
  }
  await tx.done
  return changed
}

export async function deleteText(id: string) {
  const tx = (await db()).transaction(['texts', 'pages', 'deletions'], 'readwrite')
  const text = await tx.objectStore('texts').get(id)
  tx.objectStore('deletions').put({ id, at: Math.max(Date.now(), text?.updatedAt ?? 0) })
  for (const key of await tx.objectStore('pages').index('textId').getAllKeys(id)) tx.objectStore('pages').delete(key)
  tx.objectStore('texts').delete(id)
  await tx.done
}
