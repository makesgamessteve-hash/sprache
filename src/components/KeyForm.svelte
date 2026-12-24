<script lang="ts">
  import { checkAccess, MODELS } from '../lib/claude'
  import { changeSettings, notify, setKey, store } from '../lib/store.svelte'
  import type { ModelId } from '../lib/types'

  let { onsaved }: { onsaved?: () => void } = $props()
  let key = $state('')
  let model = $state<ModelId | ''>(store.settings.model)
  let busy = $state(false)
  let error = $state('')

  // Rough price of preparing 1,000 words, 200 of them unknown.
  const perText = (m: (typeof MODELS)[number]) => (m.output * 0.025).toFixed(2)

  async function submit(event: SubmitEvent) {
    event.preventDefault()
    if (!model) return
    busy = true
    error = ''
    const next = key.trim() || store.key
    try {
      await checkAccess(next, model)
      await setKey(next)
      await changeSettings({ model })
      key = ''
      notify('Connected to Claude')
      onsaved?.()
    } catch (e) {
      error = (e as Error).message
    }
    busy = false
  }
</script>

<form class="stack" onsubmit={submit}>
  <label class="field">
    Claude API key
    <small>
      Stored only on this device and never part of an export. Create a separate key with a low
      spending limit in the <a href="https://platform.claude.com/" target="_blank" rel="noreferrer">Claude Console</a>.
    </small>
    <input class="input" type="password" bind:value={key} required={!store.key} autocomplete="off"
      placeholder={store.key ? 'Saved. Enter a new key to replace it.' : 'sk-ant-…'} />
  </label>
  <label class="field">
    Model
    <small>Price: rough estimate for preparing a new text of 1,000 words.</small>
    <select class="input" bind:value={model} required>
      <option value="" disabled>Choose…</option>
      {#each MODELS as m (m.id)}<option value={m.id}>{m.name}: {m.hint}, about ${perText(m)}</option>{/each}
    </select>
  </label>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  <div class="row">
    <button class="btn main" disabled={busy}>{busy ? 'Checking…' : 'Save'}</button>
    {#if store.key}
      <button type="button" class="btn danger" onclick={() => setKey('')}>Remove key</button>
    {/if}
  </div>
</form>
