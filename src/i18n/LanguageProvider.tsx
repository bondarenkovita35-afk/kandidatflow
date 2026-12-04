import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { getLang, setLang as setGlobalLang, t, type Lang } from './i18n'

interface LanguageContextValue {
  lang: Lang
  setLang: (lang: Lang) => void
}

const LanguageContext = createContext<LanguageContextValue | null>(null)

/**
 * Holds the UI language. Children are re-mounted when the language changes (key={lang}), so
 * every t() call is evaluated again. Server data in the query cache is kept.
 */
export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(getLang)

  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])

  const setLang = useCallback((next: Lang) => {
    setGlobalLang(next)
    setLangState(next)
  }, [])

  return (
    <LanguageContext.Provider value={{ lang, setLang }}>
      <div key={lang} className="contents">
        {children}
      </div>
    </LanguageContext.Provider>
  )
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext)
  if (!ctx) throw new Error('useLanguage must be used inside LanguageProvider')
  return ctx
}

/** SV / EN toggle. */
export function LanguageSwitcher({ className = '' }: { className?: string }) {
  const { lang, setLang } = useLanguage()
  return (
    <div role="group" aria-label={t('Språk')} className={`inline-flex overflow-hidden rounded-md border border-slate-300 text-xs ${className}`}>
      {(
        [
          ['sv', 'SV', 'Svenska'],
          ['en', 'EN', 'English'],
        ] as const
      ).map(([value, short, name]) => (
        <button
          key={value}
          type="button"
          lang={value}
          aria-pressed={lang === value}
          aria-label={name}
          onClick={() => setLang(value)}
          className={`px-2 py-1 font-semibold focus-visible:outline-2 focus-visible:outline-blue-600 ${
            lang === value ? 'bg-slate-800 text-white' : 'bg-white text-slate-700 hover:bg-slate-100'
          }`}
        >
          {short}
        </button>
      ))}
    </div>
  )
}
