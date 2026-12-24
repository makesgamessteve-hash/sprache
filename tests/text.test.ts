import { describe, expect, it } from 'vitest'
import { cleanBody, decodeFile, pageBreaks, pageText, placeTokens, sentenceAt, splitRuby, wordId } from '../src/lib/text'
import type { Token } from '../src/lib/types'

const cut = (text: string, tokens: Token[]) => tokens.map((t) => text.slice(t.p, t.p + t.n))

describe('placeTokens', () => {
  it('places words, including repeated ones, on the original text', () => {
    const text = 'L’amico va a casa. Va bene.'
    const tokens = placeTokens(text, [
      { s: "L'", l: 'il' }, { s: 'amico', l: '' }, { s: 'va', l: 'andare' }, { s: 'a', l: '' },
      { s: 'casa', l: '' }, { s: 'Va', l: 'andare' }, { s: 'bene', l: '' },
    ], 'it')
    expect(cut(text, tokens)).toEqual(['L’', 'amico', 'va', 'a', 'casa', 'Va', 'bene'])
    expect(tokens.map((t) => t.l)).toEqual(['il', 'amico', 'andare', 'a', 'casa', 'andare', 'bene'])
  })
  it('adds words that were left out and drops invented ones', () => {
    const text = 'Il gatto nero dorme.'
    const tokens = placeTokens(text, [{ s: 'Il', l: 'il' }, { s: 'cane', l: '' }, { s: 'dorme', l: 'dormire' }], 'it')
    expect(cut(text, tokens)).toEqual(['Il', 'gatto', 'nero', 'dorme'])
  })
  it('does not find short words inside longer ones', () => {
    const text = 'Mangia a casa'
    expect(placeTokens(text, [{ s: 'a', l: '' }], 'it').map((t) => t.p)).toEqual([0, 7, 9])
  })
  it('does not skip a passage because of a far match', () => {
    const middle = 'parola '.repeat(30)
    const text = `uno ${middle}fine`
    const tokens = placeTokens(text, [{ s: 'fine', l: '' }], 'it')
    expect(tokens).toHaveLength(32)
  })
  it('handles Japanese and names', () => {
    const text = '田中さんは本を読みました。'
    const tokens = placeTokens(text, [
      { s: '田中', l: '*', r: 'たなか' }, { s: 'さん', l: '' }, { s: 'は', l: '' }, { s: '本', l: '', r: 'ほん' },
      { s: 'を', l: '' }, { s: '読みました', l: '読む', r: 'よみました' },
    ], 'ja')
    expect(cut(text, tokens).join('')).toBe('田中さんは本を読みました')
    expect(tokens[0]).toMatchObject({ l: '田中', x: true })
    expect(tokens[5]).toMatchObject({ l: '読む', r: 'よみました' })
  })
})

describe('pages', () => {
  it.each([
    ['it', 'Questa è una frase di prova, lunga abbastanza. '.repeat(200)],
    ['ja', '私は昨日図書館で本を読みました。'.repeat(200)],
    ['zh-Hans', '没有标点的文字'.repeat(500)],
    ['ja', '𠮟る'.repeat(1500)],
  ])('covers a long %s text completely', (lang, body) => {
    const breaks = pageBreaks(body, lang)
    expect(breaks.length).toBeGreaterThan(3)
    expect(breaks.map((_, i) => pageText(body, breaks, i)).join('')).toBe(body)
    for (let i = 0; i < breaks.length; i++) {
      const page = pageText(body, breaks, i)
      expect(page.length).toBeGreaterThan(0)
      expect(page.length).toBeLessThan(2900)
      expect(page.isWellFormed()).toBe(true)
    }
  })
  it('keeps a short text on one page', () => expect(pageBreaks('Ciao.', 'it')).toEqual([0]))
})

it('finds the sentence around a word', () => {
  expect(sentenceAt('Primo. Il gatto dorme. Fine.', 10, 'it')).toBe('Il gatto dorme.')
  expect(sentenceAt('猫です。\n犬がいる。', 6, 'ja')).toBe('犬がいる。')
})

it('keeps furigana above the kanji', () => {
  expect(splitRuby('読みました', 'よみました')).toEqual({ before: '', base: '読', ruby: 'よ', after: 'みました' })
  expect(splitRuby('お茶', 'おちゃ')).toEqual({ before: 'お', base: '茶', ruby: 'ちゃ', after: '' })
  expect(splitRuby('ある', 'ある').base).toBe('')
  expect(splitRuby('图书馆', 'túshūguǎn')).toMatchObject({ base: '图书馆', ruby: 'túshūguǎn' })
})

it('reads old text encodings', () => {
  expect(decodeFile(new Uint8Array([0x63, 0x61, 0x66, 0xe9]).buffer, 'fr')).toBe('café')
  expect(decodeFile(new Uint8Array([0x93, 0xfa, 0x96, 0x7b]).buffer, 'ja')).toBe('日本')
  expect(decodeFile(new TextEncoder().encode('però').buffer as ArrayBuffer, 'it')).toBe('però')
})

it('normalises text and word ids', () => {
  expect(cleanBody('\uFEFFa\r\n\r\n\r\n\r\nb  \n')).toBe('a\n\nb')
  expect(wordId('it', 'Perche\u0301')).toBe(wordId('it', 'perché'))
})
