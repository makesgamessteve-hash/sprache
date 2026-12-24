<script lang="ts">
  import { languageName } from '../lib/languages'
  import { loadPages, notify, removeText, saveText, statusOf, store, switchLanguage } from '../lib/store.svelte'
  import type { Page, TextDoc } from '../lib/types'

  let pages = $state.raw<Record<string, Page[]>>({})
  $effect(() => {
    const texts = store.texts
    Promise.all(texts.map(async (t) => [t.id, await loadPages(t.id)] as const)).then(
      (all) => (pages = Object.fromEntries(all)),
    )
  })

  function summary(text: TextDoc) {
    let total = 0
    let known = 0
    const fresh = new Set<string>()
    const learning = new Set<string>()
    for (const page of pages[text.id] ?? []) {
      for (const t of page.tokens) {
        const s = statusOf(t, text.lang)
        total++
        if (s === 'known' || s === 'ignored') known++
        else (s === 'new' ? fresh : learning).add(t.l)
      }
    }
    return { total, percent: total ? Math.floor((known / total) * 100) : 0, fresh: fresh.size, learning: learning.size }
  }

  const backupDue = $derived(
    store.words.size > 0 && Date.now() - store.settings.lastBackup > 14 * 86_400_000,
  )

  async function remove(text: TextDoc) {
    if (!confirm(`Delete “${text.title}”? Your words are kept.`)) return
    await removeText(text.id)
  }
  async function rename(text: TextDoc) {
    const title = prompt('Title', text.title)?.trim()
    if (title) await saveText({ ...text, title, updatedAt: Date.now() }).then(() => notify('Renamed'))
  }
</script>

{#snippet card(text: TextDoc, s: ReturnType<typeof summary>)}
  <article class="card stack tight">
    <a class="title" href="#/read/{text.id}" lang={text.lang} dir="auto">{text.title}</a>
    {#if s.total}
      <div class="bar"><i style:width="{s.percent}%"></i></div>
      <p class="small soft">{s.percent}% known · {s.fresh} new · {s.learning} learning</p>
    {:else}
      <p class="small soft">Not opened yet</p>
    {/if}
    <div class="row between">
      <span class="small soft">Page {text.currentPage + 1} of {text.breaks.length}{#if s.total && (pages[text.id]?.length ?? 0) < text.breaks.length}{' '}· based on {pages[text.id]?.length} prepared{/if}</span>
      <span>
        <button class="icon small" onclick={() => rename(text)}>Rename</button>
        <button class="icon small" onclick={() => remove(text)}>Delete</button>
      </span>
    </div>
  </article>
{/snippet}

<main class="stack">
  <div class="row between">
    <h1>Read</h1>
    <select class="input lang" aria-label="Language" value={store.settings.activeLang}
      onchange={(e) => switchLanguage(e.currentTarget.value)}>
      {#each store.languages as l (l.code)}<option value={l.code}>{languageName(l.code)}</option>{/each}
    </select>
  </div>
  <a class="btn main add" href="#/add">Add a text</a>

  {#if backupDue}
    <p class="small soft">
      {store.settings.lastBackup ? 'Your last backup is more than two weeks old.' : 'You have no backup yet.'}
      <a href="#/settings">Export one in Settings</a>
    </p>
  {/if}

  {#each store.texts as text (text.id)}
    {@render card(text, summary(text))}
  {:else}
    <p class="soft">No texts yet. Add something you would like to read: an article, a song, a chapter.</p>
  {/each}
</main>

<style>
  .lang { width: auto; max-width: 60%; }
  .add { display: grid; place-items: center; text-decoration: none; }
  .title { font-size: 1.15rem; font-weight: 650; color: inherit; text-decoration: none; padding: 0.3rem 0; overflow-wrap: anywhere; }
  .icon.small { font-size: 0.875rem; color: var(--soft); padding: 0 0.5rem; }
</style>
