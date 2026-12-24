<script lang="ts">
  import { estimateCost } from '../lib/claude'
  import { languageName } from '../lib/languages'
  import { saveText, store } from '../lib/store.svelte'
  import { cleanBody, decodeFile, pageBreaks } from '../lib/text'

  let title = $state('')
  let body = $state('')
  let error = $state('')
  const language = $derived(store.language!)
  const cost = $derived(
    body.trim() && store.settings.model ? estimateCost(body, language, store.settings.model) : 0,
  )

  async function pick(event: Event & { currentTarget: HTMLInputElement }) {
    const file = event.currentTarget.files?.[0]
    if (!file) return
    error = ''
    if (file.size > 5_000_000) {
      error = 'This file is larger than 5 MB. Split it into smaller parts.'
      return
    }
    const text = decodeFile(await file.arrayBuffer(), language.code)
    if (text.includes('\0')) {
      error = 'This is not a plain text file. PDF, Word and EPUB files are not supported yet.'
      return
    }
    body = text
    title ||= file.name.replace(/\.[^.]+$/, '')
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault()
    const clean = cleanBody(body)
    if (!clean) return
    const now = Date.now()
    const id = crypto.randomUUID()
    await saveText({
      id, lang: language.code, body: clean,
      title: title.trim() || clean.split('\n')[0]!.slice(0, 60),
      breaks: pageBreaks(clean, language.code),
      currentPage: 0, addedAt: now, updatedAt: now,
    })
    location.hash = `#/read/${id}`
  }
</script>

<main>
  <form class="stack" onsubmit={submit}>
    <h1>Add a text in {languageName(language.code)}</h1>
    <label class="field">
      Text file
      <input class="input" type="file" accept=".txt,text/plain" onchange={pick} />
    </label>
    <label class="field">
      or paste the text
      <textarea class="input" bind:value={body} lang={language.code} dir="auto" required></textarea>
    </label>
    <label class="field">
      Title
      <input class="input" bind:value={title} placeholder="First line of the text" maxlength="200" />
    </label>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    {#if cost}
      <p class="small soft">
        Preparing the whole text costs roughly {cost < 0.01 ? 'less than $0.01' : `$${cost.toFixed(2)}`}.
        Pages are prepared as you read, so you only pay for what you open.
      </p>
    {/if}
    <div class="row">
      <button class="btn main" disabled={!body.trim()}>Start reading</button>
      <a class="btn cancel" href="#/">Cancel</a>
    </div>
  </form>
</main>

<style>
  .cancel { text-decoration: none; display: inline-flex; align-items: center; }
</style>
