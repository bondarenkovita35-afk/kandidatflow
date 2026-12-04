import type { ReactNode } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { useOrg } from '../auth/OrgProvider'
import { t } from '../i18n/i18n'
import { LanguageSwitcher } from '../i18n/LanguageProvider'
import { Button } from './ui'

const navClass = ({ isActive }: { isActive: boolean }) =>
  `rounded-md px-3 py-1.5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-blue-600 ${
    isActive ? 'bg-blue-50 text-blue-800' : 'text-slate-700 hover:bg-slate-100'
  }`

export function Layout({ children }: { children: ReactNode }) {
  const { profile, signOut } = useAuth()
  const { org, orgId, isAdmin, selectOrg } = useOrg()
  const navigate = useNavigate()

  return (
    <div className="min-h-screen">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2"
      >
        {t('Hoppa till innehållet')}
      </a>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5">
          <NavLink to={orgId ? '/' : '/admin'} className="flex items-center gap-2 font-semibold text-slate-900">
            <img src="/favicon.svg" alt="" className="h-7 w-7" />
            KandidatFlow
          </NavLink>
          <nav aria-label={t('Huvudmeny')} className="flex flex-wrap items-center gap-1">
            {orgId && (
              <>
                <NavLink to="/" end className={navClass}>
                  {t('Tavla')}
                </NavLink>
                <NavLink to="/jobb" className={navClass}>
                  {t('Tjänster')}
                </NavLink>
                <NavLink to="/kandidater" className={navClass}>
                  {t('Kandidater')}
                </NavLink>
              </>
            )}
            {isAdmin && (
              <NavLink to="/admin" className={navClass}>
                {t('Administration')}
              </NavLink>
            )}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <LanguageSwitcher />
            <span className="hidden text-sm text-slate-600 sm:inline">
              {profile?.full_name}
              {!isAdmin && org ? <span className="text-slate-400"> · {org.name}</span> : null}
            </span>
            <Button size="sm" variant="ghost" onClick={() => void signOut()}>
              {t('Logga ut')}
            </Button>
          </div>
        </div>
        {isAdmin && orgId && (
          <div className="border-t border-amber-200 bg-amber-50" role="region" aria-label={t('Administratörsläge')}>
            <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-3 px-4 py-1.5 text-sm text-amber-950">
              <span>
                {t('Administratörsläge – du arbetar i')} <strong data-testid="active-org-name">{org?.name ?? '…'}</strong>{' '}
                {t('som')} {profile?.full_name}
              </span>
              <Button
                size="sm"
                variant="ghost"
                className="ml-auto"
                onClick={() => {
                  selectOrg(null)
                  navigate('/admin')
                }}
              >
                {t('Lämna organisationen')}
              </Button>
            </div>
          </div>
        )}
      </header>
      <main id="main" className="mx-auto max-w-[1600px] px-4 py-5">
        {children}
      </main>
    </div>
  )
}
