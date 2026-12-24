import { hasNoSpaces, isDense } from './languages'
import type { Token } from './types'

export interface RawToken {
  s: string
  l: string
  r?: string
}

const LETTER = /[\p{L}\p{M}]/u
const letterCount = (s: string) => s.match(/\p{L}/gu)?.length ?? 0
const plainQuotes = (s: string) => s.replace(/[’‘ʼ]/g, "'")

export function cleanBody(text: string): string {
  return text
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .normalize('NFC')
}

/** Reads a text file that may not be UTF-8, as older files often are not. */
export function decodeFile(bytes: ArrayBuffer, lang: string): string {
  const data = new Uint8Array(bytes)
  if (data[0] === 0xff && data[1] === 0xfe) return new TextDecoder('utf-16le').decode(data)
  if (data[0] === 0xfe && data[1] === 0xff) return new TextDecoder('utf-16be').decode(data)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(data)
  } catch {
    const legacy: Record<string, string> = {
      ja: 'shift_jis', 'zh-Hans': 'gb18030', 'zh-Hant': 'big5', yue: 'big5', ko: 'euc-kr',
      ru: 'windows-1251', uk: 'windows-1251', bg: 'windows-1251', el: 'windows-1253', tr: 'windows-1254',
      pl: 'windows-1250', cs: 'windows-1250', hu: 'windows-1250', sk: 'windows-1250',
    }
    return new TextDecoder(legacy[lang] ?? 'windows-1252').decode(data)
  }
}

/** Sentences with their start position; line breaks always end a sentence. */
export function sentences(text: string, lang: string): { start: number; text: string }[] {
  const segmenter = new Intl.Segmenter(lang, { granularity: 'sentence' })
  const out: { start: number; text: string }[] = []
  for (const line of text.matchAll(/[^\n]*\n*/g)) {
    if (!line[0]) continue
    for (const s of segmenter.segment(line[0])) out.push({ start: line.index + s.index, text: s.segment })
  }
  return out
}

export function sentenceAt(text: string, position: number, lang: string): string {
  const all = sentences(text, lang)
  const hit = all.findLast((s) => s.start <= position)
  return (hit?.text ?? '').trim()
}

/** Start positions of pages, cut at sentence ends. */
export function pageBreaks(body: string, lang: string): number[] {
  const target = isDense(lang) ? 500 : 1400
  const breaks = [0]
  let start = 0
  for (const s of sentences(body, lang)) {
    const end = s.start + s.text.length
    if (s.start > start && end - start > target) {
      breaks.push(s.start)
      start = s.start
    }
    // A single "sentence" can be endless, for instance in a text without punctuation.
    while (end - start > target * 2) {
      let cut = start + target
      const space = body.lastIndexOf(' ', cut)
      if (space > start + target / 2) cut = space + 1
      // Never cut a character that takes two units in half.
      if (/[\uDC00-\uDFFF]/.test(body[cut] ?? '')) cut += 1
      breaks.push(cut)
      start = cut
    }
  }
  return breaks
}

export function pageText(body: string, breaks: number[], number: number): string {
  return body.slice(breaks[number], breaks[number + 1])
}

function fallbackTokens(text: string, offset: number, lang: string): Token[] {
  const out: Token[] = []
  for (const s of new Intl.Segmenter(lang, { granularity: 'word' }).segment(text)) {
    if (LETTER.test(s.segment)) {
      out.push({ p: offset + s.index, n: s.segment.length, l: s.segment.toLocaleLowerCase(lang) })
    }
  }
  return out
}

/**
 * Places the words Claude found onto the original text. The text itself is
 * never taken from the answer: words that are not really there are dropped, and
 * words that were left out are added in the form in which they are written.
 */
export function placeTokens(text: string, raw: RawToken[], lang: string): Token[] {
  const source = plainQuotes(text)
  const spaced = !hasNoSpaces(lang)
  const tokens: Token[] = []
  let cursor = 0

  for (const item of raw) {
    const surface = plainQuotes(item.s.normalize('NFC').trim())
    if (!LETTER.test(surface)) continue
    let at = source.indexOf(surface, cursor)
    while (at >= 0 && spaced && !isWholeWord(source, at, surface, cursor)) at = source.indexOf(surface, at + 1)
    // A match far ahead means this word was invented; do not skip the text between.
    if (at < 0 || letterCount(source.slice(cursor, at)) > 60) continue
    if (at > cursor) tokens.push(...fallbackTokens(text.slice(cursor, at), cursor, lang))
    const token: Token = { p: at, n: surface.length, l: (item.l.trim() || text.slice(at, at + surface.length)).normalize('NFC') }
    if (item.l.trim() === '*') {
      token.l = text.slice(at, at + surface.length)
      token.x = true
    }
    if (item.r?.trim()) token.r = item.r.trim()
    tokens.push(token)
    cursor = at + surface.length
  }
  if (cursor < text.length) tokens.push(...fallbackTokens(text.slice(cursor), cursor, lang))
  return tokens
}

function isWholeWord(source: string, at: number, surface: string, cursor: number): boolean {
  const before = source[at - 1] ?? ''
  const after = source[at + surface.length] ?? ''
  return (at === cursor || !LETTER.test(before)) && (surface.endsWith("'") || !LETTER.test(after))
}

const toHiragana = (s: string) =>
  s.replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
const KANA = /[\u3040-\u30ff]/

/**
 * Keeps furigana above the kanji only: 読みました + よみました gives
 * 読 with よ above it, followed by みました.
 */
export function splitRuby(surface: string, reading: string) {
  let start = 0
  let readStart = 0
  let end = surface.length
  let readEnd = reading.length
  const s = toHiragana(surface)
  const r = toHiragana(reading)
  while (end > start && readEnd > readStart && KANA.test(s[end - 1]!) && s[end - 1] === r[readEnd - 1]) end--, readEnd--
  while (start < end && readStart < readEnd && KANA.test(s[start]!) && s[start] === r[readStart]) start++, readStart++
  return {
    before: surface.slice(0, start),
    base: surface.slice(start, end),
    ruby: reading.slice(readStart, readEnd),
    after: surface.slice(end),
  }
}

export function wordId(lang: string, lemma: string): string {
  return `${lang}|${lemma.normalize('NFC').toLocaleLowerCase(lang)}`
}
