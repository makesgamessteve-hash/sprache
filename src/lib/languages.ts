const CODES = [
  'af', 'ar', 'hy', 'eu', 'bn', 'bs', 'bg', 'yue', 'ca', 'zh-Hans', 'zh-Hant', 'hr', 'cs', 'da', 'nl', 'en',
  'eo', 'et', 'fil', 'fi', 'fr', 'gl', 'ka', 'de', 'el', 'he', 'hi', 'hu', 'is', 'id', 'ga', 'it', 'ja', 'kk',
  'km', 'ko', 'lo', 'la', 'lv', 'lt', 'mk', 'ms', 'mt', 'mn', 'my', 'ne', 'nb', 'fa', 'pl', 'pt', 'pa', 'ro',
  'ru', 'sr', 'sk', 'sl', 'es', 'sw', 'sv', 'ta', 'te', 'th', 'tr', 'uk', 'ur', 'uz', 'vi', 'cy',
]

const names = new Intl.DisplayNames('en', { type: 'language' })

export function languageName(code: string): string {
  if (code === 'zh-Hans') return 'Chinese (simplified)'
  if (code === 'zh-Hant') return 'Chinese (traditional)'
  return names.of(code) ?? code
}

export const LANGUAGES = CODES.map((code) => ({ code, name: languageName(code) })).sort((a, b) =>
  a.name.localeCompare(b.name, 'en'),
)

export const LEVELS = ['Beginner', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2']

/** Written without spaces between words. */
export function hasNoSpaces(lang: string): boolean {
  return /^(ja|zh|yue|th|lo|km|my)\b/.test(lang)
}

export function isDense(lang: string): boolean {
  return /^(ja|zh|yue)\b/.test(lang)
}

/** What the pronunciation is written in, for the prompt. */
export function readingSystem(lang: string): string {
  if (lang === 'ja') return 'hiragana'
  if (lang.startsWith('zh')) return 'Hanyu Pinyin with tone marks'
  if (lang === 'yue') return 'Jyutping with tone numbers'
  return 'the standard romanisation in Latin letters'
}

export function speechTag(lang: string): string {
  return { 'zh-Hans': 'zh-CN', 'zh-Hant': 'zh-TW', yue: 'zh-HK' }[lang] ?? lang
}
