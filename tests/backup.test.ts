import 'fake-indexeddb/auto'
import { beforeEach, expect, it } from 'vitest'
import { createBackup, parseBackup, restoreBackup } from '../src/lib/backup'
import { db, saveKey } from '../src/lib/db'
import { newCard, rate } from '../src/lib/schedule'
import type { Word } from '../src/lib/types'

const word = (lemma: string, change: Partial<Word> = {}): Word => ({
  id: `it|${lemma}`, lang: 'it', lemma, display: lemma, status: 'learning', meaning: 'x', pos: 'noun', reading: '',
  card: rate(newCard(), 3).card, createdAt: 1, updatedAt: 1, ...change,
})
const stores = ['languages', 'texts', 'pages', 'words', 'reviews', 'meta'] as const

beforeEach(async () => {
  const d = await db()
  for (const s of stores) await d.clear(s)
  await d.put('languages', { code: 'it', translateInto: 'English', startLevel: 2, showReading: false, addedAt: 1 })
  await d.put('texts', { id: 't', lang: 'it', title: 'T', body: 'Ciao.', breaks: [0], currentPage: 0, addedAt: 1, updatedAt: 1 })
  await d.put('pages', { id: 't:0', textId: 't', lang: 'it', number: 0, tokens: [{ p: 0, n: 4, l: 'ciao' }], explained: true })
  await d.put('words', word('ciao'))
  await d.put('reviews', { id: 'r', wordId: 'it|ciao', at: 1, rating: 3 })
})

it('restores everything on an empty device', async () => {
  const before = await createBackup()
  const d = await db()
  for (const s of stores) await d.clear(s)
  await restoreBackup(parseBackup(JSON.stringify(before)), 'merge')
  expect({ ...(await createBackup()), exportedAt: 0 }).toEqual({ ...before, exportedAt: 0 })
})

it('never contains the API key, and keeps it on import', async () => {
  await saveKey('sk-ant-secret')
  const json = JSON.stringify(await createBackup())
  expect(json).not.toContain('secret')
  await restoreBackup(parseBackup(json), 'replace')
  expect(await (await db()).get('meta', 'secrets')).toEqual({ anthropicKey: 'sk-ant-secret' })
})

it('merges by keeping the latest change', async () => {
  const backup = await createBackup()
  const d = await db()
  await d.put('words', word('ciao', { meaning: 'newer', updatedAt: 5 }))
  await d.put('words', word('solo-qui'))
  backup.words.push(word('nuovo'))
  await restoreBackup(backup, 'merge')
  expect((await d.get('words', 'it|ciao'))?.meaning).toBe('newer')
  expect(await d.count('words')).toBe(3)
  await restoreBackup(backup, 'replace')
  expect(await d.count('words')).toBe(2)
  expect((await d.get('words', 'it|ciao'))?.meaning).toBe('x')
})

it('changes nothing if an import fails halfway', async () => {
  const backup = await createBackup()
  backup.words.push({ ...word('kaputt'), id: undefined as unknown as string })
  await expect(restoreBackup(backup, 'replace')).rejects.toThrow()
  expect(await (await db()).count('words')).toBe(1)
  expect(await (await db()).count('texts')).toBe(1)
})

it('rejects files that are not valid backups', async () => {
  expect(() => parseBackup('hello')).toThrow(/not a Sprache backup/)
  expect(() => parseBackup('{}')).toThrow(/not a Sprache backup/)
  expect(() => parseBackup('null')).toThrow(/not a Sprache backup/)
  const backup = await createBackup()
  expect(() => parseBackup(JSON.stringify({ ...backup, format: 2 }))).toThrow(/newer version/)
  expect(() => parseBackup(JSON.stringify({ ...backup, words: [{ id: 'x' }] }))).toThrow(/damaged/)
})
