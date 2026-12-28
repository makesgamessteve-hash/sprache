import 'fake-indexeddb/auto'
import { beforeEach, expect, it } from 'vitest'
import { createBackup, deletedHere, parseBackup, restoreBackup } from '../src/lib/backup'
import { db, deleteText, record, saveKey } from '../src/lib/db'

const stores = ['languages', 'texts', 'pages', 'words', 'events', 'deletions', 'meta'] as const
const it_ = (lemma: string) => ({ id: `it|${lemma}`, lang: 'it', lemma })
const wipe = async () => {
  for (const s of stores) await (await db()).clear(s)
}
const state = async () => ({ ...(await createBackup()), exportedAt: 0, words: await (await db()).getAll('words') })
const file = async () => parseBackup(JSON.stringify(await createBackup()))

beforeEach(async () => {
  await wipe()
  const d = await db()
  await d.put('languages', { code: 'it', translateInto: 'English', startLevel: 2, showReading: false, addedAt: 1 })
  await d.put('texts', { id: 't', lang: 'it', title: 'T', body: 'Ciao.', breaks: [0], currentPage: 0, addedAt: 1, updatedAt: 1 })
  await d.put('pages', { id: 't:0', textId: 't', lang: 'it', number: 0, tokens: [{ p: 0, n: 4, l: 'ciao' }], explained: true })
  await record([
    { word: it_('ciao'), change: { type: 'explained', display: 'ciao', meaning: 'hello', pos: 'interjection', reading: '' } },
    { word: it_('ciao'), change: { type: 'status', status: 'learning', example: { sentence: 'Ciao.', surface: 'Ciao', textId: 't' } } },
    { word: it_('ciao'), change: { type: 'answer', rating: 3 } },
  ])
})

it('restores everything on an empty device', async () => {
  const before = await state()
  const backup = await file()
  await wipe()
  await restoreBackup(backup, 'merge')
  expect(await state()).toEqual(before)
  expect(before.words[0]).toMatchObject({ meaning: 'hello', status: 'learning', card: { reps: 1 } })
})

it('changes nothing when the same backup is imported again', async () => {
  const before = await state()
  await restoreBackup(await file(), 'merge')
  expect(await state()).toEqual(before)
})

it('never contains the API key, and keeps it on import', async () => {
  await saveKey('sk-ant-secret')
  const json = JSON.stringify(await createBackup())
  expect(json).not.toContain('secret')
  await restoreBackup(parseBackup(json), 'replace')
  expect(await (await db()).get('meta', 'secrets')).toEqual({ anthropicKey: 'sk-ant-secret' })
})

it('keeps what was learned on both sides', async () => {
  const backup = await file()
  // This device goes on without the backup, and the other device without this one.
  await record([{ word: it_('ciao'), change: { type: 'edited', fields: { meaning: 'hi' } } }])
  await record([{ word: it_('solo'), change: { type: 'status', status: 'known' } }])
  const last = backup.events.at(-1)!
  backup.events.push({ ...last, id: 'other-1', device: 'other', at: last.at + 60_000, change: { type: 'answer', rating: 4 } })
  await restoreBackup(backup, 'merge')
  const d = await db()
  expect(await d.get('words', 'it|ciao')).toMatchObject({ meaning: 'hi', card: { reps: 2 } })
  expect(await d.count('words')).toBe(2)
  await restoreBackup(backup, 'replace')
  expect(await d.get('words', 'it|ciao')).toMatchObject({ meaning: 'hello', card: { reps: 2 } })
  expect(await d.count('words')).toBe(1)
})

it('does not bring back deleted texts unless asked', async () => {
  const backup = await file()
  const d = await db()
  await deleteText('t')
  expect(await deletedHere(backup)).toHaveLength(1)
  await restoreBackup(backup, 'merge')
  expect([await d.count('texts'), await d.count('pages')]).toEqual([0, 0])
  await restoreBackup(backup, 'merge', true)
  expect([await d.count('texts'), await d.count('pages')]).toEqual([1, 1])
  expect(await deletedHere(await file())).toHaveLength(0)
})

it('passes deletions on to other devices, but keeps texts that were used later', async () => {
  const d = await db()
  const text = (await d.get('texts', 't'))!
  await deleteText('t')
  const backup = await file()
  await d.clear('deletions')
  await d.put('texts', text)
  await restoreBackup(backup, 'merge')
  expect(await d.count('texts')).toBe(0)
  await d.put('texts', { ...text, updatedAt: Date.now() + 1000 })
  await restoreBackup(backup, 'merge')
  expect(await d.count('texts')).toBe(1)
})

it('changes nothing if an import fails halfway', async () => {
  const before = await state()
  const backup = await file()
  backup.events.push({ ...backup.events[0]!, id: undefined as unknown as string })
  await expect(restoreBackup(backup, 'replace')).rejects.toThrow()
  expect(await state()).toEqual(before)
})

it('rejects files that are not valid backups', async () => {
  for (const bad of ['hello', '{}', 'null']) expect(() => parseBackup(bad)).toThrow(/not a Sprache backup/)
  const backup = await createBackup()
  expect(() => parseBackup(JSON.stringify({ ...backup, format: 3 }))).toThrow(/newer version/)
  expect(() => parseBackup(JSON.stringify({ ...backup, events: [{ id: 'x' }] }))).toThrow(/damaged/)
  expect(() => parseBackup('{"app":"sprache","format":1}')).toThrow(/damaged/)
})
