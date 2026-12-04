import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { en } from '../../src/i18n/en'
import { getLang, setLang, t } from '../../src/i18n/i18n'

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return name === 'i18n' ? [] : sourceFiles(path)
    return /\.(ts|tsx)$/.test(name) ? [path] : []
  })
}

describe('translations', () => {
  afterEach(() => setLang('sv'))

  it('has an English translation for every t() / msg() string in src/', () => {
    const missing: string[] = []
    const keyPattern = /(?<![\w.])(?:t|msg)\(\s*'([^']*)'/g
    for (const file of sourceFiles('src')) {
      for (const match of readFileSync(file, 'utf8').matchAll(keyPattern)) {
        const key = match[1]!
        if (!(key in en)) missing.push(`${file}: ${key}`)
      }
    }
    expect(missing).toEqual([])
  })

  it('keeps the same {placeholders} in English as in Swedish', () => {
    const names = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()
    for (const [sv, english] of Object.entries(en)) {
      expect(names(english), sv).toEqual(names(sv))
    }
  })

  it('switches language and interpolates values', () => {
    expect(getLang()).toBe('sv')
    expect(t('{name} flyttades till {stage}.', { name: 'Alva', stage: 'Intervju' })).toBe('Alva flyttades till Intervju.')
    setLang('en')
    expect(t('{name} flyttades till {stage}.', { name: 'Alva', stage: 'Interview' })).toBe('Alva was moved to Interview.')
    // Unknown strings fall back to the Swedish source instead of showing a key.
    expect(t('Okänd text')).toBe('Okänd text')
  })
})
