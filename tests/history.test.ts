import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createBackup, restoreBackup } from '../src/lib/backup'
import { db, record, type Draft } from '../src/lib/db'
import { replay } from '../src/lib/history'
import type { Status, Word, WordChange } from '../src/lib/types'

/** Repeatable randomness, so that a failure can be reproduced from its seed. */
function dice(seed: number) {
  return (n: number) => {
    seed = (Math.imul(seed ^ (seed >>> 15), 2246822507) + 0x9e3779b9) | 0
    return Math.abs(seed ^ (seed >>> 13)) % n
  }
}
function randomDraft(roll: (n: number) => number): Draft {
  const lemma = ['uno', 'due', 'tre', 'quattro'][roll(4)]!
  const changes: WordChange[] = [
    { type: 'answer', rating: 1 + roll(4) },
    { type: 'answer', rating: 3 },
    { type: 'status', status: (['new', 'learning', 'known', 'ignored'] as Status[])[roll(4)]! },
    { type: 'edited', fields: { meaning: ['', 'a', 'b'][roll(3)]! } },
    { type: 'explained', display: lemma, meaning: `m${roll(9)}`, pos: 'noun', reading: '' },
  ]
  return { word: { id: `it|${lemma}`, lang: 'it', lemma }, change: changes[roll(changes.length)]! }
}
const words = async () => (await db()).getAll('words')
const events = async () => (await db()).getAll('events')
async function load(state: { w: Word[]; e: Awaited<ReturnType<typeof events>> }) {
  const d = await db()
  await d.clear('words')
  await d.clear('events')
  for (const w of state.w) await d.put('words', w)
  for (const e of state.e) await d.put('events', e)
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2026, 0, 1) })
  await load({ w: [], e: [] })
})
afterEach(() => vi.useRealTimers())

it.each([1, 2, 3, 4, 5, 6, 7, 8])('replaying gives exactly the stored words (seed %i)', async (seed) => {
  const roll = dice(seed)
  for (let i = 0; i < 80; i++) {
    // Mostly forwards; now and then somebody sets the clock back.
    vi.setSystemTime(Date.now() + (roll(12) ? roll(5 * 86_400_000) : -roll(3 * 86_400_000)))
    await record([randomDraft(roll)])
  }
  const all = await events()
  expect(all).toHaveLength(80)
  for (const word of await words()) expect(replay(all.filter((e) => e.wordId === word.id))).toEqual(word)
})

it.each([1, 2, 3, 4])('two devices agree, whichever imports first (seed %i)', async (seed) => {
  const roll = dice(seed * 101)
  const empty = { w: [] as Word[], e: [] as Awaited<ReturnType<typeof events>> }
  const work = async (offset: number) => {
    await load(empty)
    vi.setSystemTime(Date.UTC(2026, 0, 1) + offset)
    for (let i = 0; i < 40; i++) {
      vi.setSystemTime(Date.now() + roll(2 * 86_400_000))
      await record([randomDraft(roll)])
    }
    return { w: await words(), e: await events(), backup: await createBackup() }
  }
  const a = await work(0)
  const b = await work(7_200_000)
  await load(a)
  await restoreBackup(b.backup, 'merge')
  const onA = await words()
  await load(b)
  await restoreBackup(a.backup, 'merge')
  expect(await words()).toEqual(onA)
  expect(await events()).toHaveLength(80)
})

it('skips a change when its condition no longer holds', async () => {
  const word = { id: 'it|uno', lang: 'it', lemma: 'uno' }
  await record([{ word, change: { type: 'edited', fields: { meaning: 'mine' } } }])
  const change = { type: 'explained' as const, display: 'uno', meaning: 'theirs', pos: '', reading: '' }
  expect(await record([{ word, change, when: (w) => !w?.meaning }])).toEqual([])
  expect((await words())[0]?.meaning).toBe('mine')
  expect(await events()).toHaveLength(1)
})
