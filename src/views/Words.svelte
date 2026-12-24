<script lang="ts">
  import { schedulePercent } from '../lib/format'
  import { editWord, setStatus, store } from '../lib/store.svelte'
  import type { Status, Word } from '../lib/types'

  let filter = $state<Status | 'all'>('learning')
  let search = $state('')
  let limit = $state(100)
  let openId = $state('')

  const all = $derived([...store.words.values()])
  const counts = $derived.by(() => {
    const c = { new: 0, learning: 0, known: 0, ignored: 0 }
    for (const w of all) c[w.status]++
    return c
  })
  const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  const found = $derived.by(() => {
    const q = plain(search.trim())
    return all
      .filter((w) => (filter === 'all' || w.status === filter) && (!q || [w.display, w.lemma, w.meaning, w.reading].some((s) => plain(s).includes(q))))
      .sort((a, b) => a.lemma.localeCompare(b.lemma, a.lang))
  })
  const statuses: { id: Status; label: string }[] = [
    { id: 'new', label: 'New' }, { id: 'learning', label: 'Learning' }, { id: 'known', label: 'Known' }, { id: 'ignored', label: 'Ignored' },
  ]

  async function save(event: SubmitEvent & { currentTarget: HTMLFormElement }, word: Word) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const edited = await editWord(word, {
      display: String(data.get('display')).trim() || word.lemma,
      reading: String(data.get('reading')).trim(),
      meaning: String(data.get('meaning')).trim(),
    })
    const status = data.get('status') as Status
    if (status !== word.status) await setStatus(edited, status)
    openId = ''
  }
</script>

<main class="stack">
  <h1>Words</h1>
  <p class="soft">{counts.known} known · {counts.learning} learning · {counts.new} new</p>
  <input class="input" type="search" placeholder="Search words and meanings" aria-label="Search" bind:value={search} />
  <select class="input" aria-label="Filter by status" bind:value={filter}>
    <option value="all">All words</option>
    {#each statuses as s (s.id)}<option value={s.id}>{s.label} ({counts[s.id]})</option>{/each}
  </select>

  <ul>
    {#each found.slice(0, limit) as word (word.id)}
      <li>
        <button class="line" aria-expanded={openId === word.id} onclick={() => (openId = openId === word.id ? '' : word.id)}>
          <span class="grow"><b lang={word.lang}>{word.display}</b> <span class="small soft">{word.reading}</span><br />
            <span class="small">{word.meaning || '–'}</span></span>
          {#if word.status === 'learning'}
            <span class="strength small soft">{schedulePercent(word)}%<span class="bar"><i style:width="{schedulePercent(word)}%"></i></span></span>
          {:else}<span class="small soft">{statuses.find((s) => s.id === word.status)?.label}</span>{/if}
        </button>
        {#if openId === word.id}
          <form class="stack edit" onsubmit={(e) => save(e, word)}>
            <label class="field">Word <input class="input" name="display" value={word.display} lang={word.lang} /></label>
            <label class="field">Pronunciation <input class="input" name="reading" value={word.reading} /></label>
            <label class="field">Meaning <input class="input" name="meaning" value={word.meaning} /></label>
            <label class="field">Status
              <select class="input" name="status" value={word.status}>
                {#each statuses as s (s.id)}<option value={s.id}>{s.label}</option>{/each}
              </select>
            </label>
            <button class="btn main">Save</button>
          </form>
        {/if}
      </li>
    {:else}
      <li class="soft none">No words here.</li>
    {/each}
  </ul>
  {#if found.length > limit}<button class="btn" onclick={() => (limit += 200)}>Show more ({found.length - limit})</button>{/if}
</main>

<style>
  ul { list-style: none; margin: 0; padding: 0; }
  li { border-top: 1px solid var(--line); }
  .none { padding: 1rem 0; }
  .line { display: flex; gap: 0.75rem; align-items: center; width: 100%; padding: 0.6rem 0; background: none; border: 0; text-align: start; overflow-wrap: anywhere; }
  .strength { width: 4rem; text-align: end; }
  .edit { padding: 0.5rem 0 1rem; }
</style>
