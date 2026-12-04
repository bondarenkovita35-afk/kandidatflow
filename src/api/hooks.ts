import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRequiredOrgId } from '../auth/OrgProvider'
import { getLang, t } from '../i18n/i18n'
import { AppError, toAppError, toFunctionError } from '../lib/errors'
import { supabase } from '../lib/supabase'
import type {
  BoardApplication,
  CandidateWithApplications,
  CvAnalysis,
  Job,
  JobStatus,
  Organization,
  Profile,
  Stage,
} from '../lib/types'
import type { CandidateInput, JobInput, NewUserInput, NextStepInput } from '../lib/validation'

// Every tenant query key starts with ['org', orgId] so switching organization
// (or signing out) can drop all of it at once.
export const keys = {
  jobs: (orgId: string) => ['org', orgId, 'jobs'] as const,
  board: (orgId: string) => ['org', orgId, 'board'] as const,
  candidates: (orgId: string) => ['org', orgId, 'candidates'] as const,
  analyses: (orgId: string, applicationId: string) => ['org', orgId, 'analyses', applicationId] as const,
}

const JOB_COLUMNS = 'id, organization_id, title, description, requirements, status, created_at, updated_at'
const APP_COLUMNS =
  'id, organization_id, candidate_id, job_id, stage, next_action, next_action_due, next_action_done, created_at, updated_at'

async function run<T>(promise: PromiseLike<{ data: unknown; error: unknown }>): Promise<T> {
  let res: { data: unknown; error: unknown }
  try {
    res = await promise
  } catch (e) {
    throw toAppError(e)
  }
  if (res.error) throw toAppError(res.error)
  return res.data as T
}

// ---------------------------------------------------------------- Jobs

export function useJobs() {
  const orgId = useRequiredOrgId()
  return useQuery({
    queryKey: keys.jobs(orgId),
    queryFn: () =>
      run<Job[]>(
        supabase.from('jobs').select(JOB_COLUMNS).eq('organization_id', orgId).order('created_at', { ascending: false }),
      ),
  })
}

export function useSaveJob() {
  const orgId = useRequiredOrgId()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, input }: { id?: string; input: JobInput }) => {
      if (id) {
        return run<Job>(
          supabase.from('jobs').update(input).eq('id', id).eq('organization_id', orgId).select(JOB_COLUMNS).single(),
        )
      }
      return run<Job>(
        supabase
          .from('jobs')
          .insert({ ...input, organization_id: orgId })
          .select(JOB_COLUMNS)
          .single(),
      )
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['org', orgId] }),
  })
}

export function useSetJobStatus() {
  const orgId = useRequiredOrgId()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: JobStatus }) =>
      run<Job>(supabase.from('jobs').update({ status }).eq('id', id).eq('organization_id', orgId).select(JOB_COLUMNS).single()),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['org', orgId] }),
  })
}

// ---------------------------------------------------------------- Board

export function useBoard() {
  const orgId = useRequiredOrgId()
  return useQuery({
    queryKey: keys.board(orgId),
    queryFn: () =>
      run<BoardApplication[]>(
        supabase
          .from('applications')
          .select(`${APP_COLUMNS}, candidate:candidates!inner(id, full_name), job:jobs!inner(id, title, status)`)
          .eq('organization_id', orgId)
          .order('updated_at', { ascending: false }),
      ),
  })
}

export function useSetStage() {
  const orgId = useRequiredOrgId()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, stage }: { id: string; stage: Stage }) =>
      run<{ id: string; stage: Stage }>(
        supabase.from('applications').update({ stage }).eq('id', id).eq('organization_id', orgId).select('id, stage').single(),
      ),
    // Optimistic update with rollback on error.
    onMutate: async ({ id, stage }) => {
      await qc.cancelQueries({ queryKey: keys.board(orgId) })
      const previous = qc.getQueryData<BoardApplication[]>(keys.board(orgId))
      qc.setQueryData<BoardApplication[]>(keys.board(orgId), (old) =>
        old?.map((a) => (a.id === id ? { ...a, stage } : a)),
      )
      return { previous }
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) qc.setQueryData(keys.board(orgId), context.previous)
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['org', orgId] }),
  })
}

export function useSaveNextStep() {
  const orgId = useRequiredOrgId()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: NextStepInput }) => {
      const hasAction = input.next_action !== ''
      return run(
        supabase
          .from('applications')
          .update({
            next_action: hasAction ? input.next_action : null,
            next_action_due: hasAction && input.next_action_due ? input.next_action_due : null,
            next_action_done: hasAction ? input.next_action_done : false,
          })
          .eq('id', id)
          .eq('organization_id', orgId)
          .select('id')
          .single(),
      )
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['org', orgId] }),
  })
}

export function useRemoveApplication() {
  const orgId = useRequiredOrgId()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const rows = await run<{ id: string }[]>(
        supabase.from('applications').delete().eq('id', id).eq('organization_id', orgId).select('id'),
      )
      if (rows.length === 0) throw new AppError(t('Posten hittades inte eller så saknar du behörighet.'), 'not_found')
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['org', orgId] }),
  })
}

// ---------------------------------------------------------------- Candidates

export function useCandidates() {
  const orgId = useRequiredOrgId()
  return useQuery({
    queryKey: keys.candidates(orgId),
    queryFn: () =>
      run<CandidateWithApplications[]>(
        supabase
          .from('candidates')
          .select(
            'id, organization_id, full_name, email, linkedin_url, experience_summary, cv_text, created_at, updated_at, applications(id, job_id, stage, job:jobs(id, title, status))',
          )
          .eq('organization_id', orgId)
          .order('full_name', { ascending: true }),
      ),
  })
}

function candidatePayload(input: CandidateInput) {
  return {
    full_name: input.full_name,
    email: input.email === '' ? null : input.email,
    linkedin_url: input.linkedin_url === '' ? null : input.linkedin_url,
    experience_summary: input.experience_summary,
    cv_text: input.cv_text,
  }
}

export function useCreateCandidate() {
  const orgId = useRequiredOrgId()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ input, jobId }: { input: CandidateInput; jobId: string }) => {
      const p = candidatePayload(input)
      // One transaction: candidate + first application (RLS applies; SECURITY INVOKER).
      return run<string>(
        supabase.rpc('create_candidate_with_application', {
          p_organization_id: orgId,
          p_job_id: jobId,
          p_full_name: p.full_name,
          p_email: p.email ?? '',
          p_linkedin_url: p.linkedin_url ?? '',
          p_experience_summary: p.experience_summary,
          p_cv_text: p.cv_text,
        }),
      )
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['org', orgId] }),
  })
}

export function useUpdateCandidate() {
  const orgId = useRequiredOrgId()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: CandidateInput }) =>
      run(
        supabase
          .from('candidates')
          .update(candidatePayload(input))
          .eq('id', id)
          .eq('organization_id', orgId)
          .select('id')
          .single(),
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['org', orgId] }),
  })
}

export function useDeleteCandidate() {
  const orgId = useRequiredOrgId()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const rows = await run<{ id: string }[]>(
        supabase.from('candidates').delete().eq('id', id).eq('organization_id', orgId).select('id'),
      )
      if (rows.length === 0) throw new AppError(t('Posten hittades inte eller så saknar du behörighet.'), 'not_found')
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['org', orgId] }),
  })
}

export function useAddApplication() {
  const orgId = useRequiredOrgId()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ candidateId, jobId }: { candidateId: string; jobId: string }) =>
      run(
        supabase
          .from('applications')
          .insert({ organization_id: orgId, candidate_id: candidateId, job_id: jobId })
          .select('id')
          .single(),
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['org', orgId] }),
  })
}

// ---------------------------------------------------------------- AI CV analysis

export function useAiStatus() {
  return useQuery({
    queryKey: ['ai-status'],
    staleTime: 5 * 60_000,
    retry: 1,
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke<{ configured: boolean }>('ai-cv-analysis', {
        body: { action: 'status' },
      })
      if (error) throw await toFunctionError(error)
      return data ?? { configured: false }
    },
  })
}

export function useCvAnalyses(applicationId: string) {
  const orgId = useRequiredOrgId()
  return useQuery({
    queryKey: keys.analyses(orgId, applicationId),
    queryFn: () =>
      run<CvAnalysis[]>(
        supabase
          .from('cv_analyses')
          .select('id, application_id, result, model, created_at')
          .eq('organization_id', orgId)
          .eq('application_id', applicationId)
          .order('created_at', { ascending: false })
          .limit(1),
      ),
  })
}

export function useRunCvAnalysis() {
  const orgId = useRequiredOrgId()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (applicationId: string) => {
      const { data, error } = await supabase.functions.invoke<{ analysis: CvAnalysis }>('ai-cv-analysis', {
        // The AI writes its result in the current UI language.
        body: { action: 'analyze', application_id: applicationId, language: getLang() },
      })
      if (error) throw await toFunctionError(error)
      if (!data?.analysis) throw new AppError(t('Tomt svar från servern.'), 'empty')
      return data.analysis
    },
    onSuccess: (_d, applicationId) => qc.invalidateQueries({ queryKey: keys.analyses(orgId, applicationId) }),
  })
}

// ---------------------------------------------------------------- Admin

export function useOrganizations(enabled = true) {
  return useQuery({
    queryKey: ['admin', 'organizations'],
    enabled,
    queryFn: () => run<Organization[]>(supabase.from('organizations').select('id, name, created_at').order('name')),
  })
}

export function useCreateOrganization() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (name: string) =>
      run<Organization>(supabase.from('organizations').insert({ name }).select('id, name, created_at').single()),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin'] }),
  })
}

export function useProfiles(enabled = true) {
  return useQuery({
    queryKey: ['admin', 'profiles'],
    enabled,
    queryFn: () =>
      run<Profile[]>(
        supabase.from('profiles').select('id, role, organization_id, full_name, email, created_at').order('created_at', {
          ascending: false,
        }),
      ),
  })
}

export function useCreateUser() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (input: NewUserInput) => {
      const { data, error } = await supabase.functions.invoke<{ user: Profile }>('admin-create-user', {
        body: {
          email: input.email,
          password: input.password,
          full_name: input.full_name,
          role: input.role,
          organization_id: input.role === 'customer' ? input.organization_id : null,
        },
      })
      if (error) throw await toFunctionError(error)
      if (!data?.user) throw new AppError(t('Tomt svar från servern.'), 'empty')
      return data.user
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin'] }),
  })
}
