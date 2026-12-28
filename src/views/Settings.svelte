<script lang="ts">
  import KeyForm from '../components/KeyForm.svelte'
  import LanguageForm from '../components/LanguageForm.svelte'
  import { createBackup, deletedHere, deliverBackup, parseBackup, restoreBackup, type Backup } from '../lib/backup'
  import { languageName } from '../lib/languages'
  import { changeSettings, loadAll, notify, store, switchLanguage } from '../lib/store.svelte'

  let adding = $state(false)
  let error = $state('')
  let incoming = $state.raw<Backup | undefined>()
  let deleted = $state(0)
  let bringBack = $state(false)
  let importing = $state(false)
  const wordCount = $derived(new Set(incoming?.events.map((e) => e.wordId)).size)
  // Made in advance: the share sheet only opens directly after a tap.
  let prepared = $state.raw<Backup | undefined>()
  $effect(() => {
    void createBackup().then((b) => (prepared = b))
  })

  async function exportAll() {
    error = ''
    try {
      if (await deliverBackup({ ...prepared!, exportedAt: Date.now() })) await changeSettings({ lastBackup: Date.now() })
    } catch {
      error = 'The export did not work. Nothing was lost; please try again.'
    }
  }
  async function pick(event: Event & { currentTarget: HTMLInputElement }) {
    const input = event.currentTarget
    const file = input.files?.[0]
    error = ''
    incoming = undefined
    if (!file) return
    try {
      const backup = parseBackup(await file.text())
      deleted = (await deletedHere(backup)).length
      bringBack = false
      incoming = backup
    } catch (e) {
      error = (e as Error).message
    }
    input.value = ''
  }
  async function restore(mode: 'merge' | 'replace') {
    if (mode === 'replace' && !confirm('Replace everything on this device with the backup? Texts and words that are not in the backup are deleted.')) return
    importing = true
    try {
      await restoreBackup(incoming!, mode, bringBack)
      incoming = undefined
      await loadAll()
      prepared = await createBackup()
      notify('Import finished')
    } catch {
      error = 'The import failed. Nothing was changed.'
    }
    importing = false
  }
  const date = (t: number) => new Date(t).toLocaleDateString(undefined, { dateStyle: 'medium' })
</script>

<main class="stack">
  {#if !store.language}<a href="#/">‹ Back</a>{/if}
  <h1>Settings</h1>

  <section class="card stack">
    <h2>Export and import</h2>
    <p class="small soft">
      A backup contains your languages, texts, words and progress, but not your API key. Your data exists only
      in this browser, so export it now and then, and use it to move to another device.
    </p>
    <p class="small">Last export: {store.settings.lastBackup ? date(store.settings.lastBackup) : 'never'}</p>
    <button class="btn main" disabled={!prepared || !store.language} onclick={exportAll}>Export backup</button>
    <label class="field">
      Import backup
      <input class="input" type="file" accept=".json,application/json" onchange={pick} />
    </label>
    {#if incoming}
      <div class="stack tight" role="status">
        <p>
          Backup from {date(incoming.exportedAt)}: {incoming.languages.map((l) => languageName(l.code)).join(', ') || 'no languages'},
          {incoming.texts.length} texts, {wordCount} words.
        </p>
        {#if deleted}
          <label class="check">
            <input type="checkbox" bind:checked={bringBack} />
            Also bring back {deleted} {deleted === 1 ? 'text' : 'texts'} I deleted on this device
          </label>
        {/if}
        <div class="row">
          <button class="btn main" disabled={importing} onclick={() => restore('merge')}>{importing ? 'Importing…' : 'Add to this device'}</button>
          {#if store.language}<button class="btn danger" disabled={importing} onclick={() => restore('replace')}>Replace everything</button>{/if}
        </div>
        <p class="small soft">Adding combines the learning history of both. If a text exists in both, the most recently used one is kept.</p>
      </div>
    {/if}
    {#if error}<p class="error" role="alert">{error}</p>{/if}
  </section>

  {#if store.language}
    <section class="card stack">
      <h2>Languages</h2>
      <select class="input" aria-label="Current language" value={store.settings.activeLang} onchange={(e) => switchLanguage(e.currentTarget.value)}>
        {#each store.languages as l (l.code)}<option value={l.code}>{languageName(l.code)}</option>{/each}
      </select>
      {#if adding}
        <LanguageForm onsaved={() => ((adding = false), notify('Language added'))} />
        <button class="btn" onclick={() => (adding = false)}>Cancel</button>
      {:else}
        <button class="btn" onclick={() => (adding = true)}>Add a language</button>
        <details>
          <summary>Options for {languageName(store.language.code)}</summary>
          <LanguageForm language={store.language} onsaved={() => notify('Saved. This applies to pages prepared from now on.')} />
        </details>
      {/if}
    </section>
  {/if}

  <section class="card stack">
    <h2>Claude</h2>
    <KeyForm />
    <p class="small soft">
      Estimated spending on this device: ${store.settings.spent.toFixed(2)}. The Claude Console shows the exact amount.
    </p>
  </section>
</main>

<style>
  summary { min-height: 44px; display: flex; align-items: center; cursor: pointer; }
</style>
