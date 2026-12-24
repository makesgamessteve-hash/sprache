import { z } from 'zod'
import { db } from './db'
import { LANGUAGES } from './languages'

const count = z.number().int().nonnegative()
const time = z.number().nonnegative()

const language = z.object({
  code: z.string().refine((c) => LANGUAGES.some((l) => l.code === c), 'unknown language'),
  translateInto: z.string(),
  startLevel: z.number().int().min(0).max(6),
  showReading: z.boolean(),
  addedAt: time,
})
const text = z.object({
  id: z.string().min(1),
  lang: z.string(),
  title: z.string(),
  body: z.string(),
  breaks: z.array(count).min(1),
  currentPage: count,
  addedAt: time,
  updatedAt: time,
})
const page = z.object({
  id: z.string().min(1),
  textId: z.string(),
  lang: z.string(),
  number: count,
  tokens: z.array(
    z.object({ p: count, n: count, l: z.string(), r: z.string().optional(), x: z.boolean().optional() }),
  ),
  explained: z.boolean(),
})
const word = z.object({
  id: z.string().min(1),
  lang: z.string(),
  lemma: z.string(),
  display: z.string(),
  status: z.enum(['new', 'learning', 'known', 'ignored']),
  meaning: z.string(),
  pos: z.string(),
  reading: z.string(),
  example: z.object({ sentence: z.string(), surface: z.string(), textId: z.string() }).optional(),
  card: z
    .object({
      due: time, stability: z.number(), difficulty: z.number(), elapsed_days: z.number(),
      scheduled_days: z.number(), learning_steps: count, reps: count, lapses: count,
      state: z.number().int().min(0).max(3), last_review: time.optional(),
    })
    .optional(),
  createdAt: time,
  updatedAt: time,
})
const review = z.object({ id: z.string().min(1), wordId: z.string(), at: time, rating: z.number().int().min(1).max(4) })

const backupSchema = z.object({
  app: z.literal('sprache'),
  format: z.literal(1),
  exportedAt: time,
  languages: z.array(language),
  texts: z.array(text),
  pages: z.array(page),
  words: z.array(word),
  reviews: z.array(review),
})
export type Backup = z.infer<typeof backupSchema>

/** Everything except settings and API keys. */
export async function createBackup(): Promise<Backup> {
  const tx = (await db()).transaction(['languages', 'texts', 'pages', 'words', 'reviews'])
  const [languages, texts, pages, words, reviews] = await Promise.all([
    tx.objectStore('languages').getAll(),
    tx.objectStore('texts').getAll(),
    tx.objectStore('pages').getAll(),
    tx.objectStore('words').getAll(),
    tx.objectStore('reviews').getAll(),
  ])
  return { app: 'sprache', format: 1, exportedAt: Date.now(), languages, texts, pages, words, reviews }
}

export function parseBackup(json: string): Backup {
  let data: unknown
  try {
    data = JSON.parse(json)
  } catch {
    throw new Error('This file is not a Sprache backup, or it is damaged.')
  }
  if ((data as Backup | null)?.app !== 'sprache') throw new Error('This file is not a Sprache backup.')
  if ((data as { format: number }).format > 1) throw new Error('This backup was made by a newer version of the app.')
  const result = backupSchema.safeParse(data)
  if (!result.success) {
    throw new Error(`This backup is damaged (${result.error.issues[0]?.path.join('.')}). Nothing was changed.`)
  }
  return result.data as Backup
}

/**
 * "merge" keeps what is on the device and, where both have the same word or
 * text, the version that was changed last. "replace" removes it first.
 * Runs in one transaction: it either works completely or changes nothing.
 */
export async function restoreBackup(backup: Backup, mode: 'merge' | 'replace') {
  const tx = (await db()).transaction(['languages', 'texts', 'pages', 'words', 'reviews'], 'readwrite')
  const store = {
    languages: tx.objectStore('languages'),
    texts: tx.objectStore('texts'),
    pages: tx.objectStore('pages'),
    words: tx.objectStore('words'),
    reviews: tx.objectStore('reviews'),
  }
  try {
    if (mode === 'replace') for (const s of Object.values(store)) await s.clear()
    for (const l of backup.languages) if (!(await store.languages.get(l.code))) await store.languages.put(l)
    for (const t of backup.texts) {
      const mine = await store.texts.get(t.id)
      if (!mine || mine.updatedAt < t.updatedAt) await store.texts.put(t)
    }
    for (const p of backup.pages) {
      const mine = await store.pages.get(p.id)
      if (!mine || (!mine.explained && p.explained)) await store.pages.put(p)
    }
    for (const w of backup.words) {
      const mine = await store.words.get(w.id)
      if (!mine || mine.updatedAt < w.updatedAt) await store.words.put(w)
    }
    for (const r of backup.reviews) await store.reviews.put(r)
    await tx.done
  } catch (error) {
    try {
      tx.abort()
    } catch {
      // Already aborted by the failure itself.
    }
    await tx.done.catch(() => {})
    throw error
  }
}

/** Uses the share sheet on phones (where downloads get lost), a download elsewhere. */
export async function deliverBackup(backup: Backup): Promise<boolean> {
  const name = `sprache-${new Date(backup.exportedAt).toISOString().slice(0, 10)}.json`
  const file = new File([JSON.stringify(backup)], name, { type: 'application/json' })
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return true
    } catch (error) {
      if ((error as Error).name === 'AbortError') return false
    }
  }
  const url = URL.createObjectURL(file)
  const link = Object.assign(document.createElement('a'), { href: url, download: name })
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
  return true
}
