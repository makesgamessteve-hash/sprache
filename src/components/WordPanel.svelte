<script lang="ts">
  import { translateSentence } from '../lib/claude'
  import { schedulePercent } from '../lib/format'
  import { speak } from '../lib/speech'
  import { access, blankWord, editWord, lookUp, notify, setStatus, store } from '../lib/store.svelte'
  import { wordId } from '../lib/text'
  import type { Example, Status } from '../lib/types'

  let { lang, lemma, reading = '', ignored = false, example, onclose }: {
    lang: string; lemma: string; reading?: string; ignored?: boolean; example: Example; onclose: () => void
  } = $props()

  const word = $derived(store.words.get(wordId(lang, lemma)) ?? { ...blankWord(lang, lemma), status: (ignored ? 'ignored' : 'new') as Status })
  let editing = $state(false)
  let draft = $state('')
  let busy = $state(false)
  let error = $state('')
  let translation = $state('')

  // Fetch a missing meaning as soon as the panel opens for a word to be learned.
  let asked = false
  $effect(() => {
    if (!asked && word.status === 'learning' && !word.meaning && store.canAsk) {
      asked = true
      void run(() => lookUp(word, example.sentence, example.surface))
    }
  })

  async function run(job: () => Promise<unknown>) {
    busy = true
    error = ''
    try {
      await job()
    } catch (e) {
      error = (e as Error).message
    }
    busy = false
  }
  async function move(status: Status) {
    await setStatus(word, status, example)
    if (status !== 'learning') onclose()
  }
  async function saveMeaning(event: SubmitEvent) {
    event.preventDefault()
    await editWord(word, { meaning: draft.trim() })
    editing = false
  }
  function say(text: string) {
    if (!speak(text, lang)) notify('This device has no voice for this language. You can add one in its system settings.')
  }
</script>

<section class="panel" aria-label="Word">
  <div class="row between top">
    <div class="grow">
      <h2 lang={lang} dir="auto">{word.display}</h2>
      <p class="small soft">{[word.reading || reading, word.pos].filter(Boolean).join(' · ')}</p>
    </div>
    <button class="icon" aria-label="Listen" onclick={() => say(example.surface)}>🔊</button>
    <button class="icon" aria-label="Close" onclick={onclose}>✕</button>
  </div>

  {#if editing}
    <form class="row" onsubmit={saveMeaning}>
      <!-- svelte-ignore a11y_autofocus -->
      <input class="input grow" aria-label="Meaning" bind:value={draft} autofocus maxlength="300" />
      <button class="btn main">Save</button>
    </form>
  {:else if word.meaning}
    <p class="meaning">{word.meaning}</p>
  {:else}
    <p class="soft">{busy ? 'Looking it up…' : 'No meaning saved yet.'}</p>
  {/if}

  {#if translation}<p class="translation">{translation}</p>{/if}
  {#if error}<p class="error small" role="alert">{error}</p>{/if}

  <div class="row small-buttons">
    {#if word.status === 'learning'}
      <span class="small soft">Learning · strength {schedulePercent(word)}%</span>
      <button class="btn" onclick={() => move('known')}>I know this</button>
      <button class="btn" onclick={() => move('ignored')}>Ignore</button>
    {:else if word.status === 'known'}
      <button class="btn main" onclick={() => move('learning')}>I forgot this</button>
    {:else}
      <button class="btn main" onclick={() => move('learning')}>Learn this word</button>
      <button class="btn" onclick={() => move('known')}>I know this</button>
    {/if}
    {#if !editing}
      <button class="btn" onclick={() => ((draft = word.meaning), (editing = true))}>Edit meaning</button>
    {/if}
    {#if store.canAsk && !translation}
      <button class="btn" disabled={busy}
        onclick={() => run(async () => (translation = await translateSentence(access(), store.languages.find((l) => l.code === lang)!, example.sentence)))}>
        Translate sentence
      </button>
    {/if}
    <button class="btn" onclick={() => say(example.sentence)}>Hear sentence</button>
  </div>
</section>

<style>
  .panel {
    position: fixed; z-index: 3; inset: auto 0 calc(var(--tabs) + env(safe-area-inset-bottom));
    max-width: 42rem; margin: 0 auto; max-height: 60vh; overflow: auto;
    display: grid; gap: 0.6rem; padding: 0.75rem 1rem 1rem;
    background: var(--card); border: 1px solid var(--line); border-bottom: 0;
    border-radius: 16px 16px 0 0; box-shadow: 0 -6px 24px #0002;
  }
  .top { flex-wrap: nowrap; align-items: start; }
  h2 { font-size: 1.35rem; overflow-wrap: anywhere; }
  .meaning { font-size: 1.1rem; }
  .translation { border-left: 3px solid var(--accent); padding-left: 0.7rem; }
  .small-buttons .btn { font-size: 0.9rem; padding: 0.4rem 0.8rem; }
</style>
