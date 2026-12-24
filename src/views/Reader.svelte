<script lang="ts">
  import { onDestroy, untrack } from 'svelte'
  import WordPanel from '../components/WordPanel.svelte'
  import { MODELS } from '../lib/claude'
  import {
    blankWord, changeSettings, exampleFor, loadPages, markKnown, notify, preparePage, saveText, setStatus, statusOf, store,
  } from '../lib/store.svelte'
  import { pageText, splitRuby, wordId } from '../lib/text'
  import type { Page, Status, TextDoc, Token } from '../lib/types'

  let { text }: { text: TextDoc } = $props()

  // Opens where you stopped; afterwards this screen decides the page.
  let number = $state(untrack(() => text.currentPage))
  let page = $state.raw<Page | undefined>()
  let busy = $state(false)
  let error = $state('')
  let selected = $state.raw<Token | undefined>()
  let bulk = $state('')
  let alive = true
  onDestroy(() => (alive = false))

  const content = $derived(pageText(text.body, text.breaks, number))
  const last = $derived(text.breaks.length - 1)
  const showReading = $derived(store.language?.showReading ?? false)
  const model = $derived(MODELS.find((m) => m.id === store.settings.model)?.name)
  const fresh = $derived(new Set((page?.tokens ?? []).filter((t) => statusOf(t, text.lang) === 'new').map((t) => wordId(text.lang, t.l))).size)

  const needsHelp = (status?: Status) => status === 'new' || status === 'learning'

  const pieces = $derived.by(() => {
    const out: { text: string; token?: Token; status?: Status; ruby?: ReturnType<typeof splitRuby> }[] = []
    let at = 0
    for (const token of page?.tokens ?? []) {
      if (token.p > at) out.push({ text: content.slice(at, token.p) })
      const written = content.slice(token.p, token.p + token.n)
      const status = statusOf(token, text.lang)
      const ruby = needsHelp(status) && showReading && token.r ? splitRuby(written, token.r) : undefined
      out.push({ text: written, token, status, ruby })
      at = token.p + token.n
    }
    if (at < content.length) out.push({ text: content.slice(at) })
    return out
  })

  $effect(() => {
    const n = number
    untrack(() => void open(n))
  })

  async function open(n: number, again = false) {
    error = ''
    selected = undefined
    if (!again) page = undefined
    const saved = (await loadPages(text.id)).find((p) => p.number === n)
    if (!alive || n !== number) return
    if (saved && !again) page = saved
    if (saved?.explained && !again) return ahead(n)
    if (!store.canAsk) return
    busy = true
    try {
      const done = await preparePage(text, n, again)
      if (alive && n === number) page = done
      ahead(n)
    } catch (e) {
      if (alive && n === number) {
        error = (e as Error).message
        // The words may have been found even if explaining them failed.
        page = (await loadPages(text.id)).find((p) => p.number === n) ?? page
      }
    }
    if (n === number) busy = false
  }

  /** Prepares the next page while you read this one. Errors show when you get there. */
  function ahead(n: number) {
    if (n === number) busy = false
    if (alive && n < last && store.canAsk) preparePage(text, n + 1).catch(() => {})
  }

  async function prepareAll() {
    try {
      for (let n = 0; n <= last && alive; n++) {
        bulk = `Preparing page ${n + 1} of ${last + 1}…`
        await preparePage(text, n)
      }
      if (alive) notify('The whole text is ready to read offline')
    } catch (e) {
      notify((e as Error).message)
    }
    bulk = ''
  }

  async function turn(to: number) {
    number = to
    scrollTo(0, 0)
    await saveText({ ...text, currentPage: to, updatedAt: Date.now() })
  }

  async function select(token: Token) {
    selected = token
    if (statusOf(token, text.lang) === 'new') {
      const word = store.words.get(wordId(text.lang, token.l)) ?? blankWord(text.lang, token.l)
      await setStatus(word, 'learning', exampleFor(text, content, token))
    }
  }

  async function markRest() {
    const { count, undo } = await markKnown(page!.tokens, text.lang)
    selected = undefined
    notify(`${count} ${count === 1 ? 'word' : 'words'} marked as known`, undo)
  }

  // A tap opens highlighted words; a long press opens any word, also known ones.
  let timer: ReturnType<typeof setTimeout> | undefined
  let from = { x: 0, y: 0 }
  let pressed = false
  const tokenOf = (event: Event) => {
    const i = (event.target as Element).closest<HTMLElement>('[data-i]')?.dataset.i
    return i === undefined ? undefined : pieces[+i]?.token
  }
  function down(event: PointerEvent) {
    const token = tokenOf(event)
    pressed = false
    clearTimeout(timer)
    if (!token) return
    from = { x: event.clientX, y: event.clientY }
    timer = setTimeout(() => {
      pressed = true
      selected = token
    }, 450)
  }
  function move(event: PointerEvent) {
    if (Math.hypot(event.clientX - from.x, event.clientY - from.y) > 10) clearTimeout(timer)
  }
  function click(event: MouseEvent) {
    clearTimeout(timer)
    if (pressed) return void (pressed = false)
    const token = tokenOf(event)
    if (token && needsHelp(statusOf(token, text.lang))) void select(token)
    else selected = undefined
  }
  function keydown(event: KeyboardEvent) {
    const token = tokenOf(event)
    if (token && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault()
      void select(token)
    }
  }
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && (selected = undefined)} />

<main class={['stack', selected && 'open']}>
  <header class="row between">
    <a class="back" href="#/">‹ Texts</a>
    <span class="row">
      <button class="icon" aria-label="Smaller text" onclick={() => changeSettings({ fontSize: Math.max(15, store.settings.fontSize - 2) })}>A−</button>
      <button class="icon" aria-label="Larger text" onclick={() => changeSettings({ fontSize: Math.min(34, store.settings.fontSize + 2) })}>A+</button>
    </span>
  </header>
  {#if number === 0}<h1 lang={text.lang} dir="auto">{text.title}</h1>{/if}

  {#if busy}
    <p class="small soft" role="status">{page ? 'Looking up new words…' : 'Claude is finding the words on this page. You can already read.'}</p>
  {/if}
  {#if error}
    <p class="error" role="alert">{error}</p>
    <button class="btn" onclick={() => open(number)}>Try again</button>
  {:else if !page?.explained && !store.canAsk}
    <p class="small soft">To get help with words, <a href="#/settings">add your Claude API key</a>.</p>
  {/if}

  <!-- Highlighted words can be reached with the keyboard one by one. -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="text" lang={text.lang} dir="auto" style:font-size="{store.settings.fontSize}px"
    onpointerdown={down} onpointermove={move} onpointerup={() => clearTimeout(timer)} onpointercancel={() => clearTimeout(timer)}
    oncontextmenu={(e) => e.preventDefault()} onclick={click} onkeydown={keydown}
  >{#each pieces as piece, i (i)}{#if piece.token}<!-- svelte-ignore a11y_no_noninteractive_tabindex --><span
          data-i={i} class={[piece.status, selected === piece.token && 'selected']}
          role={needsHelp(piece.status) ? 'button' : undefined} tabindex={needsHelp(piece.status) ? 0 : undefined}
        >{#if piece.ruby?.base && piece.ruby.ruby}{piece.ruby.before}<ruby>{piece.ruby.base}<rt>{piece.ruby.ruby}</rt></ruby>{piece.ruby.after}{:else}{piece.text}{/if}</span>{:else}{piece.text}{/if}{/each}</div>

  {#if page && fresh}
    <button class="btn" onclick={markRest}>Mark the remaining {fresh} new {fresh === 1 ? 'word' : 'words'} as known</button>
  {/if}
  <div class="row between">
    <button class="btn" disabled={number === 0} onclick={() => turn(number - 1)}>Previous</button>
    <span class="small soft">Page {number + 1} of {last + 1}</span>
    <button class="btn main" disabled={number === last} onclick={() => turn(number + 1)}>Next</button>
  </div>

  {#if store.canAsk}
    <details class="small">
      <summary>More</summary>
      <div class="stack more">
        {#if last > 0}
          <button class="btn" disabled={!!bulk} onclick={prepareAll}>{bulk || 'Prepare the whole text for offline reading'}</button>
        {/if}
        {#if page}
          <button class="btn" disabled={busy} onclick={() => open(number, true)}>Analyse this page again with {model}</button>
        {/if}
      </div>
    </details>
  {/if}
</main>

{#if selected}
  {#key selected}
    <WordPanel lang={text.lang} lemma={selected.l} reading={selected.r} ignored={selected.x}
      example={exampleFor(text, content, selected)} onclose={() => (selected = undefined)} />
  {/key}
{/if}

<style>
  main.open { padding-bottom: 65vh; }
  header { min-height: 44px; }
  .back { text-decoration: none; font-weight: 550; padding: 0.6rem 0; }
  .icon { font-size: 1rem; }
  .text {
    font-family: 'Iowan Old Style', Charter, Georgia, 'Noto Serif', serif; line-height: 1.75;
    white-space: pre-wrap; overflow-wrap: break-word;
    user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; touch-action: pan-y pinch-zoom;
  }
  .text:lang(ja), .text:lang(zh), .text:lang(yue) { font-family: system-ui, sans-serif; line-height: 2.2; }
  .new, .learning { cursor: pointer; border-radius: 4px; }
  .new { background: var(--new); box-decoration-break: clone; -webkit-box-decoration-break: clone; }
  /* A gap shows where one word ends and the next begins when there are no spaces. */
  .text:is(:lang(ja), :lang(zh), :lang(yue), :lang(th), :lang(lo), :lang(km), :lang(my)) :is(.new, .learning) { margin-inline: 0.08em; }
  .learning { text-decoration: underline 2px var(--learning); text-underline-offset: 0.22em; }
  .selected { outline: 2px solid var(--accent); outline-offset: 1px; border-radius: 4px; }
  rt { font-size: 0.5em; color: var(--soft); }
  .new rt { color: inherit; }
  summary { min-height: 44px; display: flex; align-items: center; cursor: pointer; color: var(--soft); }
  .more { justify-items: start; }
</style>
