import { afterEach, expect, it, vi } from 'vitest'
import { analysePage, estimateCost, explainWords, levelFromCheck } from '../src/lib/claude'
import type { Language } from '../src/lib/types'

const japanese: Language = { code: 'ja', translateInto: 'English', startLevel: 2, showReading: true, addedAt: 0 }
const italian: Language = { ...japanese, code: 'it', startLevel: 0, showReading: false }
const access = { key: 'sk-test', model: 'claude-opus-5-6' as const }

const reply = (value: unknown, stop_reason = 'end_turn') =>
  new Response(
    JSON.stringify({
      id: 'msg', type: 'message', role: 'assistant', model: 'x', stop_reason,
      content: [{ type: 'thinking', thinking: '', signature: '' }, { type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value) }],
      usage: { input_tokens: 1000, output_tokens: 1000 },
    }),
    { headers: { 'content-type': 'application/json' } },
  )
const mock = (...responses: Response[]) => {
  const f = vi.fn(async (_url: unknown, _init?: RequestInit) => responses.shift()!)
  vi.stubGlobal('fetch', f)
  return f
}
afterEach(() => vi.unstubAllGlobals())

it('asks for levels and pronunciation only where needed', async () => {
  const f = mock(reply({ words: [{ s: '本', l: '', r: 'ほん', v: 1 }] }), reply({ words: [{ s: 'ciao', l: '' }] }))
  expect(await analysePage(access, japanese, '本')).toEqual([{ s: '本', l: '', r: 'ほん', v: 1 }])
  await analysePage({ ...access, model: 'claude-haiku-5-5' }, italian, 'ciao')
  const bodies = f.mock.calls.map((c) => JSON.parse(String(c[1]!.body)))
  const keys = bodies.map((b) => Object.keys(b.output_config.format.schema.properties.words.items.properties))
  expect(keys).toEqual([['s', 'l', 'r', 'v'], ['s', 'l']])
  expect(bodies[0].fallbacks).toBe('default')
  expect(bodies[1].fallbacks).toBeUndefined()
})

it('retries an unusable answer once and counts both costs', async () => {
  const onCost = vi.fn()
  mock(reply('{"words": [', 'max_tokens'), reply({ words: [] }))
  await analysePage({ ...access, onCost }, italian, 'x')
  expect(onCost.mock.calls).toEqual([[0.024], [0.024]])
  mock(reply('', 'schema_enforcement_failed'), reply('nonsense'))
  await expect(analysePage(access, italian, 'x')).rejects.toThrow(/unusable/)
})

it('explains a rejected key and a refusal in plain words', async () => {
  mock(new Response('{"type":"error","error":{"type":"authentication_error","message":"no"}}', { status: 401 }))
  await expect(analysePage(access, italian, 'x')).rejects.toThrow(/did not accept the API key/)
  mock(reply('', 'refusal'))
  await expect(analysePage(access, italian, 'x')).rejects.toThrow(/declined/)
})

it('matches explanations to words by number and ignores strays', async () => {
  mock(reply({ entries: [{ i: 2, d: 'il gatto', m: 'cat', p: 'noun' }, { i: 9, d: 'x', m: 'x', p: 'x' }] }))
  const found = await explainWords(access, italian, '', [{ lemma: 'cane', surface: 'cane' }, { lemma: 'gatto', surface: 'gatti' }])
  expect([...found]).toEqual([['gatto', { display: 'il gatto', meaning: 'cat', pos: 'noun', reading: '' }]])
})

it('estimates level and cost', () => {
  const words = [1, 2, 3].flatMap((level) => [1, 2, 3, 4, 5].map((n) => ({ word: `${level}${n}`, level })))
  expect(levelFromCheck(words, new Set(['11', '12', '13', '14', '21', '22', '23', '24', '25', '31']))).toBe(2)
  expect(levelFromCheck(words, new Set())).toBe(0)
  const text = 'parola '.repeat(1000)
  expect(estimateCost(text, italian, 'claude-opus-5-6')).toBeGreaterThan(0.3)
  expect(estimateCost(text, italian, 'claude-opus-5-6')).toBeLessThan(1)
  expect(estimateCost(text, italian, 'claude-haiku-5-5')).toBeLessThan(0.03)
})
