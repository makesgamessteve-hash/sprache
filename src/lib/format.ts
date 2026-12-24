import { strength } from './schedule'
import type { Word } from './types'

export const schedulePercent = (word: Word) => Math.round(strength(word) * 100)

export function dueLabel(due: number, now = Date.now()): string {
  const minutes = (due - now) / 60_000
  if (minutes <= 1) return 'now'
  if (minutes < 60) return `${Math.round(minutes)} min`
  if (minutes < 60 * 24) return `${Math.round(minutes / 60)} h`
  const days = Math.round(minutes / 1440)
  return days < 60 ? `${days} d` : `${Math.round(days / 30)} mo`
}
