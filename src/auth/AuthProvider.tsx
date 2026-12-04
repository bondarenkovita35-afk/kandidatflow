import type { Session } from '@supabase/supabase-js'
import { useQueryClient } from '@tanstack/react-query'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { msg } from '../i18n/i18n'
import { supabase } from '../lib/supabase'
import type { Profile } from '../lib/types'

type AuthStatus = 'loading' | 'signed_out' | 'signed_in' | 'error'

interface AuthContextValue {
  status: AuthStatus
  session: Session | null
  profile: Profile | null
  /** Swedish source text; translate with t() when displaying. */
  error: string | null
  signIn: (email: string, password: string) => Promise<string | null>
  signOut: () => Promise<void>
  reloadProfile: () => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [status, setStatus] = useState<AuthStatus>('loading')
  const [error, setError] = useState<string | null>(null)
  const [profileNonce, setProfileNonce] = useState(0)

  useEffect(() => {
    let active = true
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return
      setSession(data.session)
      if (!data.session) setStatus('signed_out')
    })
    const { data: sub } = supabase.auth.onAuthStateChange((event, newSession) => {
      if (!active) return
      setSession(newSession)
      if (event === 'SIGNED_OUT' || !newSession) {
        // Never leave the previous user's data in memory.
        queryClient.clear()
        setProfile(null)
        setStatus('signed_out')
      }
    })
    return () => {
      active = false
      sub.subscription.unsubscribe()
    }
  }, [queryClient])

  const userId = session?.user.id ?? null
  // Changes when the user changes or a reload is requested.
  const profileRequest = userId ? `${userId}#${profileNonce}` : null

  useEffect(() => {
    if (!profileRequest) return
    const requestUserId = profileRequest.split("#")[0]!
    let active = true
    supabase
      .from('profiles')
      .select('id, role, organization_id, full_name, email, created_at')
      .eq('id', requestUserId)
      .maybeSingle()
      .then(({ data, error: err }) => {
        if (!active) return
        if (err) {
          setError(msg('Kunde inte läsa din profil. Kontrollera anslutningen och försök igen.'))
          setStatus('error')
          return
        }
        if (!data) {
          setError(msg('Ditt konto saknar behörighet i KandidatFlow. Kontakta administratören.'))
          setStatus('error')
          return
        }
        setError(null)
        setProfile(data as Profile)
        setStatus('signed_in')
      })
    return () => {
      active = false
    }
  }, [profileRequest])

  const signIn = useCallback(async (email: string, password: string) => {
    queryClient.clear()
    const { error: err } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    if (!err) return null
    if (/invalid login credentials/i.test(err.message)) return msg('Fel e-postadress eller lösenord.')
    if (err.status === 0 || /fetch/i.test(err.message)) return msg('Kunde inte nå servern. Försök igen.')
    if (err.status === 429) return msg('För många inloggningsförsök. Vänta en stund.')
    return msg('Inloggningen misslyckades. Försök igen.')
  }, [queryClient])

  const signOut = useCallback(async () => {
    await supabase.auth.signOut({ scope: 'local' })
    queryClient.clear()
    sessionStorage.clear()
    setProfile(null)
    setSession(null)
    setStatus('signed_out')
  }, [queryClient])

  const reloadProfile = useCallback(() => setProfileNonce((n) => n + 1), [])

  const value = useMemo(
    () => ({ status, session, profile, error, signIn, signOut, reloadProfile }),
    [status, session, profile, error, signIn, signOut, reloadProfile],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
