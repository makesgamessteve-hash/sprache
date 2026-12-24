import { expect, it } from 'vitest'
import { dueWords, KNOWN_AFTER_DAYS, newCard, rate, strength } from '../src/lib/schedule'
import type { Word } from '../src/lib/types'

const DAY = 86_400_000
const start = Date.UTC(2026, 0, 1)
const make = (card = newCard(start)): Word => ({
  id: 'it|a', lang: 'it', lemma: 'a', display: 'a', status: 'learning', meaning: '', pos: '', reading: '', card, createdAt: start, updatedAt: start,
})

it('is known only after repeated success', () => {
  let card = newCard(start)
  let now = start
  let known = false
  let answers = 0
  while (!known && answers < 20) {
    ;({ card, known } = rate(card, 3, now))
    now = card.due
    answers++
  }
  expect(known).toBe(true)
  expect(answers).toBeGreaterThan(2)
  expect(card.stability).toBeGreaterThanOrEqual(KNOWN_AFTER_DAYS)
  expect(rate(card, 1, now).known).toBe(false)
})

it('loses strength over time', () => {
  const word = make(rate(newCard(start), 4, start).card)
  expect(strength(make(), start)).toBe(0)
  expect(strength(word, start)).toBeGreaterThan(0.99)
  expect(strength(word, start + 60 * DAY)).toBeLessThan(strength(word, start + 10 * DAY))
})

it('lists due learning words only, oldest first', () => {
  const due = (id: string, at: number, status: Word['status'] = 'learning') => ({ ...make(), id, status, card: { ...newCard(start), due: at } })
  const list = dueWords([due('b', start - 1), due('a', start - 5), due('later', start + 5), due('known', start - 9, 'known')], start)
  expect(list.map((w) => w.id)).toEqual(['a', 'b'])
})
