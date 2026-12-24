import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { Language, Page, Review, Secrets, Settings, TextDoc, Word } from './types'

export interface Schema extends DBSchema {
  languages: { key: string; value: Language }
  texts: { key: string; value: TextDoc; indexes: { lang: string } }
  pages: { key: string; value: Page; indexes: { textId: string } }
  words: { key: string; value: Word; indexes: { lang: string } }
  reviews: { key: string; value: Review }
  meta: { key: string; value: Settings | Secrets }
}

let connection: Promise<IDBPDatabase<Schema>> | undefined

export function db() {
  connection ??= openDB<Schema>('sprache', 1, {
    upgrade(d) {
      d.createObjectStore('languages', { keyPath: 'code' })
      d.createObjectStore('texts', { keyPath: 'id' }).createIndex('lang', 'lang')
      d.createObjectStore('pages', { keyPath: 'id' }).createIndex('textId', 'textId')
      d.createObjectStore('words', { keyPath: 'id' }).createIndex('lang', 'lang')
      d.createObjectStore('reviews', { keyPath: 'id' })
      d.createObjectStore('meta')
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

export async function deleteText(id: string) {
  const tx = (await db()).transaction(['texts', 'pages'], 'readwrite')
  for (const key of await tx.objectStore('pages').index('textId').getAllKeys(id)) tx.objectStore('pages').delete(key)
  tx.objectStore('texts').delete(id)
  await tx.done
}
