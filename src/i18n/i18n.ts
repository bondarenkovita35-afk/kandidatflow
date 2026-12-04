// Minimal gettext-style translations: the Swedish text is the key, English is looked up in
// `en`. A unit test checks that every t('...') literal in src/ has an English translation.
import { en } from './en'

export type Lang = 'sv' | 'en'
export const LANGS: readonly Lang[] = ['sv', 'en']
const STORAGE_KEY = 'kf.lang'

function initialLang(): Lang {
  try {
    const stored = globalThis.localStorage?.getItem(STORAGE_KEY)
    if (stored === 'sv' || stored === 'en') return stored
  } catch {
    // storage unavailable (private mode, tests)
  }
  return 'sv'
}

let current: Lang = initialLang()

export function getLang(): Lang {
  return current
}

export function setLang(lang: Lang): void {
  current = lang
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, lang)
  } catch {
    // ignore
  }
  const doc = (globalThis as { document?: { documentElement: { lang: string } } }).document
  if (doc) doc.documentElement.lang = lang
}

/** BCP 47 locale for dates, sorting and case-insensitive comparisons. */
export function locale(): string {
  return current === 'en' ? 'en-GB' : 'sv-SE'
}

/** Marks a Swedish source string for translation without translating it yet (use t() when displaying). */
export function msg(sv: string): string {
  return sv
}

export type Vars = Record<string, string | number>

/** Translates a Swedish source string. `{name}` placeholders are replaced from `vars`. */
export function t(sv: string, vars?: Vars): string {
  const text = current === 'en' ? (en[sv] ?? sv) : sv
  if (!vars) return text
  return text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m))
}
