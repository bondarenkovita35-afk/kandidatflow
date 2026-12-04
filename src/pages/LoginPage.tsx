import { useState, type FormEvent } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { Button, FormError, PasswordField, TextField } from '../components/ui'
import { msg, t } from '../i18n/i18n'
import { LanguageSwitcher } from '../i18n/LanguageProvider'

const SESSION_EXPIRED_FLAG = 'kf.sessionExpired'

export function LoginPage() {
  const { signIn } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(() => {
    if (localStorage.getItem(SESSION_EXPIRED_FLAG)) {
      localStorage.removeItem(SESSION_EXPIRED_FLAG)
      return msg('Din session har gått ut. Logga in igen.')
    }
    return null
  })
  const [busy, setBusy] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    if (!email.trim() || !password) {
      setError(msg('Ange e-postadress och lösenord.'))
      return
    }
    setBusy(true)
    setError(null)
    const err = await signIn(email, password)
    setBusy(false)
    if (err) setError(err)
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center px-4">
      <LanguageSwitcher className="absolute right-4 top-4" />
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center justify-center gap-2">
          <img src="/favicon.svg" alt="" className="h-9 w-9" />
          <h1 className="text-2xl font-semibold text-slate-900">KandidatFlow</h1>
        </div>
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <p className="text-sm text-slate-600">{t('Logga in med kontot du har fått av din administratör.')}</p>
          <FormError message={error ? t(error) : null} />
          <TextField
            label={t('E-post')}
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <PasswordField
            label={t('Lösenord')}
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <Button type="submit" variant="primary" loading={busy}>
            {t('Logga in')}
          </Button>
        </form>
        <p className="mt-4 text-center text-xs text-slate-500">{t('Ingen självregistrering – konton skapas av en administratör.')}</p>
      </div>
    </main>
  )
}
