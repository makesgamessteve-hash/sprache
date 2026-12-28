import 'fake-indexeddb/auto'
import { openDB } from 'idb'
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { createBackup, parseBackup, restoreBackup } from '../src/lib/backup'
import { db } from '../src/lib/db'
import { replay } from '../src/lib/history'
import type { Review, Word } from '../src/lib/types'

// Exported by the published version 1 of the app.
const json = readFileSync('tests/fixtures/backup-v1.json', 'utf8')
const v1 = JSON.parse(json)
const byId = (a: Word, b: Word) => (a.id < b.id ? -1 : 1)
const expected = [...(v1.words as Word[])].sort(byId)

it('upgrades a version 1 database without losing anything', async () => {
  const old = await openDB('sprache', 1, {
    upgrade(d) {
      d.createObjectStore('languages', { keyPath: 'code' })
      d.createObjectStore('texts', { keyPath: 'id' }).createIndex('lang', 'lang')
      d.createObjectStore('pages', { keyPath: 'id' }).createIndex('textId', 'textId')
      d.createObjectStore('words', { keyPath: 'id' }).createIndex('lang', 'lang')
      d.createObjectStore('reviews', { keyPath: 'id' })
      d.createObjectStore('meta')
    },
  })
  for (const s of ['languages', 'texts', 'pages', 'words', 'reviews']) for (const x of v1[s]) await old.put(s, x)
  await old.put('meta', { anthropicKey: 'k' }, 'secrets')
  old.close()

  const d = await db()
  expect([...d.objectStoreNames]).not.toContain('reviews')
  expect((await d.getAll('words')).sort(byId)).toEqual(expected)
  for (const s of ['languages', 'texts', 'pages'] as const) expect(await d.count(s)).toBe(v1[s].length)
  expect(await d.get('meta', 'secrets')).toEqual({ anthropicKey: 'k' })

  const events = await d.getAll('events')
  const answers = events.filter((e) => e.change.type === 'answer')
  expect(answers.map((e) => e.id).sort()).toEqual((v1.reviews as Review[]).map((r) => r.id).sort())
  for (const w of expected) expect(replay(events.filter((e) => e.wordId === w.id))).toEqual(w)
})

it('reads a version 1 backup and recognises that it is the same data', async () => {
  const before = await createBackup()
  await restoreBackup(parseBackup(json), 'merge')
  expect({ ...(await createBackup()), exportedAt: 0 }).toEqual({ ...before, exportedAt: 0 })
  await restoreBackup(parseBackup(json), 'replace')
  expect((await (await db()).getAll('words')).sort(byId)).toEqual(expected)
})
