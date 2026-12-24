export type Status = 'new' | 'learning' | 'known' | 'ignored'

export interface Language {
  code: string
  translateInto: string
  /** 0 = beginner, 1–6 = A1–C2. Words up to this level start as known. */
  startLevel: number
  showReading: boolean
  addedAt: number
}

export interface TextDoc {
  id: string
  lang: string
  title: string
  body: string
  /** Start position of every page. Stored so that pages never shift. */
  breaks: number[]
  currentPage: number
  addedAt: number
  updatedAt: number
}

/** One word on a page. `p` and `n` are position and length within the page. */
export interface Token {
  p: number
  n: number
  /** Base form */
  l: string
  /** Pronunciation of the word as written */
  r?: string
  /** Name, number or foreign word: ignored unless you decide otherwise */
  x?: boolean
}

export interface Page {
  id: string
  textId: string
  lang: string
  number: number
  tokens: Token[]
  explained: boolean
}

export interface CardState {
  due: number
  stability: number
  difficulty: number
  elapsed_days: number
  scheduled_days: number
  learning_steps: number
  reps: number
  lapses: number
  state: number
  last_review?: number
}

export interface Example {
  sentence: string
  surface: string
  textId: string
}

export interface Word {
  id: string
  lang: string
  lemma: string
  /** Form shown to the learner, e.g. "il legno" */
  display: string
  status: Status
  meaning: string
  pos: string
  reading: string
  example?: Example
  card?: CardState
  createdAt: number
  updatedAt: number
}

export interface Review {
  id: string
  wordId: string
  at: number
  rating: number
}

export type ModelId = 'claude-opus-5-6' | 'claude-sonnet-5-6' | 'claude-haiku-5-5'

export interface Settings {
  model: ModelId | ''
  activeLang: string
  fontSize: number
  lastBackup: number
  /** Estimated US dollars spent on this device */
  spent: number
}

/** Stored apart from the settings and never exported. */
export interface Secrets {
  anthropicKey: string
}
