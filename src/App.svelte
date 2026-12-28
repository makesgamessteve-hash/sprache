<script lang="ts">
  import { onBlocked } from './lib/db'
  import { dueWords } from './lib/schedule'
  import { loadAll, store } from './lib/store.svelte'
  import AddText from './views/AddText.svelte'
  import Practise from './views/Practise.svelte'
  import Reader from './views/Reader.svelte'
  import Settings from './views/Settings.svelte'
  import Start from './views/Start.svelte'
  import Texts from './views/Texts.svelte'
  import Words from './views/Words.svelte'

  let hash = $state(location.hash)
  let failed = $state('')
  const route = $derived(hash.replace(/^#\/?/, '').split('/'))
  const reading = $derived(store.texts.find((t) => t.id === route[1]))
  const due = $derived(store.ready ? dueWords(store.words.values()).length : 0)
  const setUp = $derived(!!store.language)

  let blocked = $state(false)
  onBlocked.call = () => (blocked = true)
  loadAll().catch(() => (failed = 'The browser does not allow this page to store data. Private windows often block it.'))

  const tabs = [
    { id: '', label: 'Read' },
    { id: 'practise', label: 'Practise' },
    { id: 'words', label: 'Words' },
    { id: 'settings', label: 'Settings' },
  ]
  const current = $derived(route[0] === 'read' || route[0] === 'add' ? '' : route[0])
</script>

<svelte:window onhashchange={() => ((hash = location.hash), scrollTo(0, 0))} />

{#if failed}
  <main><p class="error">{failed}</p></main>
{:else if blocked && !store.ready}
  <main><p>Sprache is being updated. Please close all other tabs and windows with Sprache; it then continues by itself.</p></main>
{:else if store.ready}
  {#if !setUp && route[0] !== 'settings'}
    <Start />
  {:else}
    {#key store.settings.activeLang}
      {#if route[0] === 'read' && reading}
        {#key reading.id}<Reader text={reading} />{/key}
      {:else if route[0] === 'add'}
        <AddText />
      {:else if route[0] === 'practise'}
        <Practise />
      {:else if route[0] === 'words'}
        <Words />
      {:else if route[0] === 'settings'}
        <Settings />
      {:else}
        <Texts />
      {/if}
    {/key}
  {/if}

  {#if setUp}
    <nav aria-label="Main">
      {#each tabs as tab (tab.id)}
        <a href="#/{tab.id}" aria-current={current === tab.id ? 'page' : undefined}>
          {tab.label}{#if tab.id === 'practise' && due}<b>{due > 99 ? '99+' : due}</b>{/if}
        </a>
      {/each}
    </nav>
  {/if}
{/if}

<div class="notice" role="status">
  {#if store.notice}
    <div>
      <span>{store.notice.text}</span>
      {#if store.notice.undo}
        <button onclick={() => (store.notice?.undo?.(), (store.notice = null))}>Undo</button>
      {/if}
    </div>
  {/if}
</div>

<style>
  nav {
    position: fixed; inset: auto 0 0; z-index: 2; display: flex; justify-content: center;
    background: var(--card); border-top: 1px solid var(--line);
    padding: 0 max(0.5rem, env(safe-area-inset-left)) env(safe-area-inset-bottom);
  }
  nav a {
    flex: 1; max-width: 10rem; height: var(--tabs); display: flex; align-items: center; justify-content: center; gap: 0.3rem;
    color: var(--soft); text-decoration: none; font-weight: 550; border-top: 3px solid transparent;
  }
  nav a[aria-current] { color: var(--accent); border-color: var(--accent); }
  nav b {
    background: var(--accent); color: var(--on-accent); font-size: 0.75rem; border-radius: 1rem; padding: 0.05rem 0.4rem;
  }
  .notice {
    position: fixed; inset: calc(0.75rem + env(safe-area-inset-top)) 1rem auto; z-index: 5;
    display: flex; justify-content: center; pointer-events: none;
  }
  .notice div {
    display: flex; align-items: center; gap: 0.75rem; padding: 0.6rem 1rem; border-radius: 10px; pointer-events: auto;
    background: var(--ink); color: var(--bg); box-shadow: 0 4px 16px #0004;
  }
  .notice button { border: 0; background: none; color: inherit; font-weight: 700; text-decoration: underline; min-height: 32px; }
</style>
