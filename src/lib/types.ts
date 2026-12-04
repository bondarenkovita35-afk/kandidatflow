import { t } from '../i18n/i18n'

export type Role = 'admin' | 'customer'

export const STAGES = ['ny', 'granskning', 'intervju', 'erbjudande', 'anstalld', 'avslagen'] as const
export type Stage = (typeof STAGES)[number]

/** Display name of a stage in the current UI language. */
export function stageLabel(stage: Stage): string {
  switch (stage) {
    case 'ny':
      return t('Ny')
    case 'granskning':
      return t('Granskning')
    case 'intervju':
      return t('Intervju')
    case 'erbjudande':
      return t('Erbjudande')
    case 'anstalld':
      return t('Anställd')
    case 'avslagen':
      return t('Avslagen')
  }
}

/** Stages where the recruitment is finished; open reminders are not active there. */
export const CLOSED_STAGES: readonly Stage[] = ['anstalld', 'avslagen']

export function isStage(value: unknown): value is Stage {
  return typeof value === 'string' && (STAGES as readonly string[]).includes(value)
}

export type JobStatus = 'open' | 'archived'

export interface Organization {
  id: string
  name: string
  created_at: string
}

export interface Profile {
  id: string
  role: Role
  organization_id: string | null
  full_name: string
  email: string
  created_at: string
}

export interface Job {
  id: string
  organization_id: string
  title: string
  description: string
  requirements: string
  status: JobStatus
  created_at: string
  updated_at: string
}

export interface Candidate {
  id: string
  organization_id: string
  full_name: string
  email: string | null
  linkedin_url: string | null
  experience_summary: string
  cv_text: string
  created_at: string
  updated_at: string
}

export interface Application {
  id: string
  organization_id: string
  candidate_id: string
  job_id: string
  stage: Stage
  next_action: string | null
  next_action_due: string | null
  next_action_done: boolean
  created_at: string
  updated_at: string
}

export interface BoardApplication extends Application {
  candidate: { id: string; full_name: string }
  job: { id: string; title: string; status: JobStatus }
}

export interface CandidateWithApplications extends Candidate {
  applications: Array<Pick<Application, 'id' | 'job_id' | 'stage'> & { job: { id: string; title: string; status: JobStatus } }>
}

export interface CvEvidence {
  quote: string
  verified: boolean
}

export interface CvAnalysisResult {
  summary: string
  matched_requirements: Array<{ requirement: string; evidence: CvEvidence[] }>
  not_found_requirements: string[]
  interview_questions: string[]
}

export interface CvAnalysis {
  id: string
  application_id: string
  result: CvAnalysisResult
  model: string
  created_at: string
}
