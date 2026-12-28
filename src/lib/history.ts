import { newCard, rate } from './schedule'
import type { Review, Word, WordChange, WordEvent } from './types'

/**
 * The learning history. Events are only ever added, never changed, and a word
 * is always the result of applying its events in order. Two devices that hold
 * the same events therefore arrive at the same words.
 *
 * Changing how an existing event type is applied changes everybody's past:
 * add a new type instead.
 */
export function applyEvent(word: Word | undefined, event: WordEvent): Word {
  const at = event.at
  const change = event.change
  if (change.type === 'snapshot') return change.word
  const current: Word = word ?? {
    id: event.wordId, lang: event.lang, lemma: event.lemma, display: event.lemma, status: 'new',
    meaning: '', pos: '', reading: '', createdAt: at, updatedAt: at,
  }
  const next: Word = { ...current, updatedAt: at }
  switch (change.type) {
    case 'explained':
      // An explanation from Claude never replaces a meaning that is already there.
      return current.meaning
        ? next
        : { ...next, display: change.display, meaning: change.meaning, pos: change.pos, reading: change.reading }
    case 'edited':
      return { ...next, ...change.fields }
    case 'status':
      if (change.example && !next.example) next.example = change.example
      // Learning a word again after forgetting it also restarts its schedule.
      if (change.status === 'learning' && (current.status !== 'learning' || !current.card)) next.card = newCard(at)
      next.status = change.status
      return next
    case 'answer': {
      const { card, known } = rate(current.card ?? newCard(at), change.rating, at)
      return { ...next, card, status: known ? 'known' : 'learning' }
    }
  }
}

/** The one order in which every device applies events. */
export function compareEvents(a: WordEvent, b: WordEvent): number {
  if (a.at !== b.at) return a.at - b.at
  // A snapshot already contains what happened up to its time.
  const rank = (e: WordEvent) => (e.change.type === 'snapshot' ? 1 : 0)
  return rank(a) - rank(b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
}

export function replay(events: WordEvent[]): Word | undefined {
  return [...events].sort(compareEvents).reduce<Word | undefined>(applyEvent, undefined)
}

export function makeEvent(target: Pick<Word, 'id' | 'lang' | 'lemma'>, change: WordChange, at: number, device: string): WordEvent {
  return { id: crypto.randomUUID(), at, device, wordId: target.id, lang: target.lang, lemma: target.lemma, change }
}

/** Marks events that were created from data saved before there was a history. */
const BEFORE_HISTORY = 'before-history'

/**
 * Turns the words and answers of version 1 into events. Answers keep their
 * place in the history; a snapshot then fixes the state the word really had.
 * Ids are derived from the content, so that converting copies of the same data
 * on two devices does not produce duplicates.
 */
export function eventsFromV1(words: Word[], reviews: Review[]): WordEvent[] {
  const answers = new Map<string, Review[]>()
  for (const r of reviews) answers.set(r.wordId, [...(answers.get(r.wordId) ?? []), r])
  const events: WordEvent[] = []
  for (const word of words) {
    const base = { device: BEFORE_HISTORY, wordId: word.id, lang: word.lang, lemma: word.lemma }
    let at = word.updatedAt
    for (const r of answers.get(word.id) ?? []) {
      events.push({ ...base, id: r.id, at: r.at, change: { type: 'answer', rating: r.rating } })
      at = Math.max(at, r.at)
    }
    events.push({ ...base, id: `snapshot:${word.id}:${at}`, at, change: { type: 'snapshot', word: { ...word, updatedAt: at } } })
  }
  return events
}
