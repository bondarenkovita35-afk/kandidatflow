import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { supabase } from '../lib/supabase'
import type { Organization } from '../lib/types'
import { useAuth } from './AuthProvider'

interface OrgContextValue {
  /** Organization whose data is shown. Customers: their own. Admins: the selected one. */
  orgId: string | null
  org: Organization | null
  isAdmin: boolean
  /** Admin only: start working in an organization (null = leave). */
  selectOrg: (id: string | null) => void
}

const OrgContext = createContext<OrgContextValue | null>(null)

const storageKey = (userId: string) => `kf.activeOrg.${userId}`

export function OrgProvider({ children }: { children: ReactNode }) {
  const { profile } = useAuth()
  const queryClient = useQueryClient()
  const isAdmin = profile?.role === 'admin'
  const [adminOrgId, setAdminOrgId] = useState<string | null>(() =>
    profile && profile.role === 'admin' ? sessionStorage.getItem(storageKey(profile.id)) : null,
  )

  const orgId = isAdmin ? adminOrgId : (profile?.organization_id ?? null)

  const orgQuery = useQuery({
    queryKey: ['org', orgId, 'organization'],
    enabled: !!orgId,
    queryFn: async () => {
      const { data, error } = await supabase.from('organizations').select('id, name, created_at').eq('id', orgId!).maybeSingle()
      if (error) throw error
      return data as Organization | null
    },
  })

  const selectOrg = useCallback(
    (id: string | null) => {
      if (!profile || profile.role !== 'admin') return
      // Remove every cached tenant query so no data from the previous organization is shown.
      queryClient.removeQueries({ queryKey: ['org'] })
      if (id) sessionStorage.setItem(storageKey(profile.id), id)
      else sessionStorage.removeItem(storageKey(profile.id))
      setAdminOrgId(id)
    },
    [profile, queryClient],
  )

  // If the stored organization no longer exists, drop the selection.
  const org = orgQuery.data ?? null
  const value = useMemo(
    () => ({ orgId: orgQuery.isSuccess && !org ? null : orgId, org, isAdmin, selectOrg }),
    [orgId, org, isAdmin, selectOrg, orgQuery.isSuccess],
  )
  return <OrgContext.Provider value={value}>{children}</OrgContext.Provider>
}

export function useOrg(): OrgContextValue {
  const ctx = useContext(OrgContext)
  if (!ctx) throw new Error('useOrg must be used inside OrgProvider')
  return ctx
}

/** Org id for pages that require one (guarded by the router). */
export function useRequiredOrgId(): string {
  const { orgId } = useOrg()
  if (!orgId) throw new Error('No active organization')
  return orgId
}
