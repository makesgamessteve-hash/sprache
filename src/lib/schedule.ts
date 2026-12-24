import { createEmptyCard, fsrs, type Card, type Grade } from 'ts-fsrs'
import type { CardState, Word } from './types'

const scheduler = fsrs({ request_retention: 0.9, enable_fuzz: true })
/** Days until recall drops to 90 %. From here on a word counts as known. */
export const KNOWN_AFTER_DAYS = 30

function pack(card: Card): CardState {
  return {
    due: card.due.getTime(),
    stability: card.stability,
    difficulty: card.difficulty,
    elapsed_days: card.elapsed_days,
    scheduled_days: card.scheduled_days,
    learning_steps: card.learning_steps,
    reps: card.reps,
    lapses: card.lapses,
    state: card.state,
    ...(card.last_review ? { last_review: card.last_review.getTime() } : {}),
  }
}

function unpack(card: CardState): Card {
  return {
    ...card,
    due: new Date(card.due),
    last_review: card.last_review ? new Date(card.last_review) : undefined,
  } as Card
}

export function newCard(now = Date.now()): CardState {
  return pack(createEmptyCard(new Date(now)))
}

export function rate(card: CardState, rating: number, now = Date.now()) {
  const next = pack(scheduler.next(unpack(card), new Date(now), rating as Grade).card)
  return { card: next, known: rating > 1 && next.stability >= KNOWN_AFTER_DAYS }
}

/** Estimated chance, 0–1, that the word would be remembered right now. */
export function strength(word: Word, now = Date.now()): number {
  if (word.status === 'known') return 1
  if (!word.card?.reps) return 0
  return scheduler.get_retrievability(unpack(word.card), new Date(now), false)
}

export function dueWords(words: Iterable<Word>, now = Date.now()): Word[] {
  return [...words]
    .filter((w) => w.status === 'learning' && (w.card?.due ?? 0) <= now)
    .sort((a, b) => (a.card?.due ?? 0) - (b.card?.due ?? 0))
}
