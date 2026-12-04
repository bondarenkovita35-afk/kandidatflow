import type { ReactNode } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useAuth } from './auth/AuthProvider'
import { OrgProvider, useOrg } from './auth/OrgProvider'
import { Layout } from './components/Layout'
import { Button, EmptyState, ErrorState, PageLoader } from './components/ui'
import { t } from './i18n/i18n'
import { isSupabaseConfigured } from './lib/supabase'
import { AdminPage } from './pages/AdminPage'
import { BoardPage } from './pages/BoardPage'
import { CandidatesPage } from './pages/CandidatesPage'
import { JobsPage } from './pages/JobsPage'
import { LoginPage } from './pages/LoginPage'

export default function App() {
  const { status, profile, error, signOut, reloadProfile } = useAuth()
  const location = useLocation()

  if (!isSupabaseConfigured) {
    return (
      <main className="mx-auto max-w-lg p-8">
        <ErrorState message={t('Appen saknar Supabase-konfiguration (VITE_SUPABASE_URL och VITE_SUPABASE_ANON_KEY). Se README.')} />
      </main>
    )
  }

  if (status === 'loading') return <PageLoader label={t('Startar KandidatFlow…')} />

  if (status === 'error') {
    return (
      <main className="mx-auto flex max-w-lg flex-col gap-3 p-8">
        <ErrorState message={error ? t(error) : t('Något gick fel.')} onRetry={reloadProfile} />
        <Button variant="ghost" onClick={() => void signOut()}>
          {t('Logga ut')}
        </Button>
      </main>
    )
  }

  if (status === 'signed_out' || !profile) {
    const next = location.pathname + location.search
    return (
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route
          path="*"
          element={<Navigate to={next === '/' ? '/login' : `/login?next=${encodeURIComponent(next)}`} replace />}
        />
      </Routes>
    )
  }

  return (
    // Keyed by user id: a different user never inherits the previous user's org selection.
    <OrgProvider key={profile.id}>
      <Layout>
        <Routes>
          <Route path="/" element={<RequireOrg><BoardPage /></RequireOrg>} />
          <Route path="/jobb" element={<RequireOrg><JobsPage /></RequireOrg>} />
          <Route path="/kandidater" element={<RequireOrg><CandidatesPage /></RequireOrg>} />
          <Route path="/admin" element={<RequireAdmin><AdminPage /></RequireAdmin>} />
          <Route path="/login" element={<AfterLoginRedirect />} />
          <Route
            path="*"
            element={
              <EmptyState title={t('Sidan finns inte')}>
                <a className="text-blue-700 underline" href="/">
                  {t('Till tavlan')}
                </a>
              </EmptyState>
            }
          />
        </Routes>
      </Layout>
    </OrgProvider>
  )
}

function AfterLoginRedirect() {
  const location = useLocation()
  const next = new URLSearchParams(location.search).get('next')
  // Only allow internal paths as redirect targets.
  const safe = next && next.startsWith('/') && !next.startsWith('//') ? next : '/'
  return <Navigate to={safe} replace />
}

function RequireOrg({ children }: { children: ReactNode }) {
  const { orgId, isAdmin } = useOrg()
  if (orgId) return <>{children}</>
  if (isAdmin) return <Navigate to="/admin" replace />
  return <ErrorState message={t('Ditt konto är inte kopplat till någon organisation. Kontakta administratören.')} />
}

function RequireAdmin({ children }: { children: ReactNode }) {
  const { isAdmin } = useOrg()
  if (!isAdmin) return <Navigate to="/" replace />
  return <>{children}</>
}
