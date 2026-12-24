<script lang="ts">
  import KeyForm from '../components/KeyForm.svelte'
  import LanguageForm from '../components/LanguageForm.svelte'
  import { store } from '../lib/store.svelte'

  let skipped = $state(false)
  const needsKey = $derived(!store.canAsk && !skipped)
</script>

<main class="stack">
  <h1>Read in the language you are learning</h1>
  <p class="soft">Known words stay plain. Unknown words are highlighted, explained, and become your flashcards.</p>
  {#if needsKey}
    <h2>1. Connect Claude</h2>
    <p class="small soft">Claude finds and explains the words in your texts. API use is billed to you by Anthropic, separately from a Claude subscription.</p>
    <KeyForm />
    <div class="row">
      <button class="btn" onclick={() => (skipped = true)}>Do this later</button>
      <a class="btn plain" href="#/settings">Import a backup</a>
    </div>
  {:else}
    <h2>2. Choose a language</h2>
    <LanguageForm onsaved={() => (location.hash = '#/add')} />
  {/if}
</main>

<style>
  .plain { text-decoration: none; display: inline-flex; align-items: center; }
</style>
