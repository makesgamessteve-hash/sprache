<script lang="ts">
  import { ClaudeError, levelFromCheck, levelWords } from '../lib/claude'
  import { LANGUAGES, LEVELS, languageName } from '../lib/languages'
  import { access, saveLanguage, store } from '../lib/store.svelte'
  import type { Language } from '../lib/types'

  let { language, onsaved }: { language?: Language; onsaved: () => void } = $props()

  // The form starts from the given language and is recreated for another one.
  // svelte-ignore state_referenced_locally
  const initial = language
  let code = $state(initial?.code ?? '')
  let translateInto = $state(initial?.translateInto ?? store.language?.translateInto ?? 'English')
  let startLevel = $state(initial?.startLevel ?? 0)
  let showReading = $state(initial?.showReading ?? false)

  let quiz = $state.raw<{ word: string; level: number }[]>([])
  let ticked = $state<string[]>([])
  let busy = $state(false)
  let error = $state('')

  const choices = $derived(LANGUAGES.filter((l) => initial || !store.languages.some((o) => o.code === l.code)))
  const draft = $derived<Language>({
    code, startLevel, showReading,
    translateInto: translateInto.trim() || 'English',
    addedAt: initial?.addedAt ?? Date.now(),
  })

  async function startCheck() {
    busy = true
    error = ''
    try {
      quiz = await levelWords(access(), draft)
      ticked = []
    } catch (e) {
      error = (e as ClaudeError).message
    }
    busy = false
  }
  function finishCheck() {
    startLevel = levelFromCheck(quiz, new Set(ticked))
    quiz = []
  }
  async function submit(event: SubmitEvent) {
    event.preventDefault()
    await saveLanguage(draft)
    onsaved()
  }
</script>

<form class="stack" onsubmit={submit}>
  {#if initial}
    <h2>{languageName(initial.code)}</h2>
  {:else}
    <label class="field">
      Language to learn
      <select class="input" bind:value={code} required
        onchange={() => ((showReading = /^(ja|zh|yue)/.test(code)), (quiz = []))}>
        <option value="" disabled>Choose…</option>
        {#each choices as l (l.code)}<option value={l.code}>{l.name}</option>{/each}
      </select>
    </label>
  {/if}
  <label class="field">
    Explain words in
    <input class="input" bind:value={translateInto} required maxlength="40" autocomplete="off" />
  </label>
  <label class="check">
    <input type="checkbox" bind:checked={showReading} />
    Show pronunciation above words I don’t know
  </label>
  <label class="field">
    Your level
    <small>Words up to this level start as known, so your first text is not full of highlights.</small>
    <select class="input" bind:value={startLevel}>
      {#each LEVELS as name, i (name)}<option value={i}>{name}</option>{/each}
    </select>
  </label>

  {#if quiz.length}
    <fieldset class="card stack">
      <legend>Tick every word you know</legend>
      <div class="quiz" lang={code}>
        {#each quiz as w (w.word)}
          <label class="check"><input type="checkbox" value={w.word} bind:group={ticked} /> {w.word}</label>
        {/each}
      </div>
      <button type="button" class="btn" onclick={finishCheck}>Set my level</button>
    </fieldset>
  {:else if store.canAsk}
    <button type="button" class="btn" disabled={!code || busy} onclick={startCheck}>
      {busy ? 'Choosing words…' : 'Not sure? Check with 30 words'}
    </button>
  {/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  <button class="btn main" disabled={!code || busy}>{initial ? 'Save' : 'Add language'}</button>
</form>

<style>
  fieldset { margin: 0; }
  legend { font-weight: 550; padding: 0 0.3rem; }
  .quiz { display: grid; grid-template-columns: repeat(auto-fill, minmax(9rem, 1fr)); }
</style>
