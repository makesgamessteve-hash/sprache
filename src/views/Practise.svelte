<script lang="ts">
  import { untrack } from 'svelte'
  import { dueLabel, schedulePercent } from '../lib/format'
  import { dueWords, rate, newCard } from '../lib/schedule'
  import { speak } from '../lib/speech'
  import { notify, reviewWord, store } from '../lib/store.svelte'
  import type { Word } from '../lib/types'

  const SESSION = 20
  let queue = $state.raw<string[]>([])
  let done = $state(0)
  let learned = $state(0)
  let shown = $state(false)
  let busy = false

  const start = () => {
    queue = dueWords(store.words.values()).slice(0, SESSION).map((w) => w.id)
    done = 0
    learned = 0
    shown = false
  }
  untrack(start)

  const word = $derived<Word | undefined>(store.words.get(queue[0] ?? ''))
  const learning = $derived([...store.words.values()].filter((w) => w.status === 'learning'))
  const moreDue = $derived(queue.length ? 0 : dueWords(store.words.values()).length)
  const nextDue = $derived(Math.min(...learning.map((w) => w.card?.due ?? Infinity)))
  const grades = [
    { rating: 1, label: 'Again' }, { rating: 2, label: 'Hard' }, { rating: 3, label: 'Good' }, { rating: 4, label: 'Easy' },
  ]

  const parts = $derived.by(() => {
    const e = word?.example
    const at = e ? e.sentence.indexOf(e.surface) : -1
    return e && at >= 0 ? [e.sentence.slice(0, at), e.surface, e.sentence.slice(at + e.surface.length)] : undefined
  })

  async function answer(rating: number) {
    if (!word || busy) return
    busy = true
    const next = await reviewWord(word, rating)
    const rest = queue.slice(1)
    // Words that come back within half an hour return at the end of this session.
    if (next.status === 'learning' && next.card!.due - Date.now() < 30 * 60_000) rest.push(next.id)
    else done++
    if (next.status === 'known') {
      learned++
      notify(`“${next.display}” is now a known word`)
    }
    shown = false
    queue = rest
    busy = false
  }
  function say(text: string) {
    if (!speak(text, word!.lang)) notify('This device has no voice for this language. You can add one in its system settings.')
  }
</script>

<main class="stack">
  <div class="row between">
    <h1>Practise</h1>
    {#if word}<span class="soft small">{queue.length} left</span>{/if}
  </div>

  {#if word}
    <section class="card face" lang={word.lang}>
      {#if parts}
        <p class="sentence" dir="auto">{parts[0]}<mark>{parts[1]}</mark>{parts[2]}</p>
      {:else}
        <p class="sentence" dir="auto"><mark>{word.display}</mark></p>
      {/if}
      {#if shown}
        <div class="stack tight">
          <div class="row">
            <h2 class="grow" dir="auto">{word.display}</h2>
            <button class="icon" aria-label="Listen" onclick={() => say(word.lemma)}>🔊</button>
          </div>
          <p class="small soft">{[word.reading, word.pos].filter(Boolean).join(' · ')}</p>
          <p class="meaning" lang="">{word.meaning || 'No meaning saved. Add one in Words.'}</p>
          <p class="small soft" lang="en">Strength before this answer: {schedulePercent(word)}%</p>
        </div>
      {/if}
    </section>
    {#if shown}
      <div class="grades">
        {#each grades as g (g.rating)}
          <button class="btn" onclick={() => answer(g.rating)}>
            {g.label}<small>{dueLabel(rate(word.card ?? newCard(), g.rating).card.due)}</small>
          </button>
        {/each}
      </div>
    {:else}
      <button class="btn main" onclick={() => (shown = true)}>Show answer</button>
    {/if}
  {:else if done}
    <section class="card stack">
      <h2>Session finished</h2>
      <p>{done} {done === 1 ? 'word' : 'words'} practised{learned ? `, ${learned} now known` : ''}.</p>
      {#if moreDue}<button class="btn main" onclick={start}>Practise {Math.min(moreDue, SESSION)} more</button>{/if}
    </section>
  {:else if moreDue}
    <button class="btn main" onclick={start}>Practise {Math.min(moreDue, SESSION)} words</button>
  {:else if learning.length}
    <p>Nothing to practise right now. The next word is due in {dueLabel(nextDue)}.</p>
  {:else}
    <p class="soft">Words you tap while reading appear here as flashcards.</p>
  {/if}
</main>

<style>
  .face { display: grid; gap: 1.2rem; min-height: 14rem; align-content: center; }
  .sentence { font-size: 1.35rem; line-height: 1.6; overflow-wrap: anywhere; }
  mark { background: var(--new); color: inherit; border-radius: 4px; padding: 0 0.1em; }
  .meaning { font-size: 1.15rem; }
  .grades { display: grid; grid-template-columns: repeat(4, 1fr); gap: 0.5rem; }
  .grades .btn { padding: 0.5rem 0.2rem; display: grid; justify-items: center; }
  .grades small { color: var(--soft); font-weight: 400; }
</style>
