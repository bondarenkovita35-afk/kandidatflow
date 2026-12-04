import { useState, type FormEvent } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { Button, FormError, TextField } from '../components/ui'

const SESSION_EXPIRED_FLAG = 'kf.sessionExpired'

export function LoginPage() {
  const { signIn } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(() => {
    if (localStorage.getItem(SESSION_EXPIRED_FLAG)) {
      localStorage.removeItem(SESSION_EXPIRED_FLAG)
      return 'Din session har gått ut. Logga in igen.'
    }
    return null
  })
  const [busy, setBusy] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    if (!email.trim() || !password) {
      setError('Ange e-postadress och lösenord.')
      return
    }
    setBusy(true)
    setError(null)
    const err = await signIn(email, password)
    setBusy(false)
    if (err) setError(err)
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center justify-center gap-2">
          <img src="/favicon.svg" alt="" className="h-9 w-9" />
          <h1 className="text-2xl font-semibold text-slate-900">KandidatFlow</h1>
        </div>
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <p className="text-sm text-slate-600">Logga in med kontot du har fått av din administratör.</p>
          <FormError message={error} />
          <TextField
            label="E-post"
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <TextField
            label="Lösenord"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <Button type="submit" variant="primary" loading={busy}>
            Logga in
          </Button>
        </form>
        <p className="mt-4 text-center text-xs text-slate-500">Ingen självregistrering – konton skapas av en administratör.</p>
      </div>
    </main>
  )
}
