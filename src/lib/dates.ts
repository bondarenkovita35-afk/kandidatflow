// All "calendar day" logic uses Europe/Stockholm. Due dates are stored as plain
// SQL `date` values ("YYYY-MM-DD") and are NEVER passed through `new Date(str)`,
// which would interpret them as UTC midnight and could shift the day.

import { getLang, locale, type Lang } from '../i18n/i18n'

export const APP_TIME_ZONE = 'Europe/Stockholm'

const dayFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: APP_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

/** Today's date in Stockholm as "YYYY-MM-DD". */
export function todayInStockholm(now: Date = new Date()): string {
  return dayFormatter.format(now)
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/

export function isValidIsoDate(value: string): boolean {
  const m = ISO_DATE.exec(value)
  if (!m) return false
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  if (mo < 1 || mo > 12 || d < 1) return false
  const daysInMonth = new Date(Date.UTC(y, mo, 0)).getUTCDate()
  return d <= daysInMonth
}

/** Compares two "YYYY-MM-DD" strings (lexical order equals chronological order). */
export function compareIsoDates(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

const MONTHS: Record<Lang, readonly string[]> = {
  sv: ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'],
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
}

/** "2026-12-09" -> "9 dec 2026" (sv) / "9 Dec 2026" (en) without any time zone conversion. */
export function formatIsoDate(value: string, today: string = todayInStockholm(), lang: Lang = getLang()): string {
  const m = ISO_DATE.exec(value)
  if (!m) return value
  const label = `${Number(m[3])} ${MONTHS[lang][Number(m[2]) - 1]}`
  return m[1] === today.slice(0, 4) ? label : `${label} ${m[1]}`
}

/** Formats a timestamp (timestamptz) in Stockholm time. */
export function formatTimestamp(value: string): string {
  return new Intl.DateTimeFormat(locale(), {
    timeZone: APP_TIME_ZONE,
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value))
}
