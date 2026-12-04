import { useState } from 'react'
import { useCandidates, useJobs, useRemoveApplication } from '../api/hooks'
import { CandidateForm } from '../components/CandidateForm'
import { useToast } from '../components/Toast'
import { Badge, Button, ErrorState, FormError, PageLoader } from '../components/ui'
import { t } from '../i18n/i18n'
import { toAppError } from '../lib/errors'
import { isStage, stageLabel, STAGES, type BoardApplication, type Stage } from '../lib/types'
import { CvAnalysisPanel } from './CvAnalysisPanel'
import { NextStepForm } from './NextStepForm'

export function ApplicationDetail({
  app,
  onMove,
  onClose,
}: {
  app: BoardApplication
  onMove: (app: BoardApplication, stage: Stage) => Promise<void>
  onClose: () => void
}) {
  const candidates = useCandidates()
  const jobs = useJobs()
  const remove = useRemoveApplication()
  const toast = useToast()
  const [editing, setEditing] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [removeError, setRemoveError] = useState<string | null>(null)

  if (candidates.isPending) return <PageLoader />
  if (candidates.isError) return <ErrorState message={toAppError(candidates.error).message} onRetry={() => void candidates.refetch()} />

  const candidate = candidates.data.find((c) => c.id === app.candidate_id)
  if (!candidate) return <ErrorState message={t('Kandidaten hittades inte.')} />

  const openJobs = (jobs.data ?? []).filter((j) => j.status === 'open')
  const otherApps = candidate.applications.filter((a) => a.id !== app.id)

  if (editing) {
    return <CandidateForm candidate={candidate} openJobs={openJobs} onDone={() => setEditing(false)} />
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-slate-600">{t('Tjänst:')}</span>
        <strong className="text-slate-900">{app.job.title}</strong>
        {app.job.status === 'archived' && <Badge>{t('Arkiverad')}</Badge>}
        <label className="ml-auto flex items-center gap-2">
          <span className="text-slate-600">{t('Etapp')}</span>
          <select
            value={app.stage}
            onChange={(e) => {
              if (isStage(e.target.value)) void onMove(app, e.target.value)
            }}
            className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm focus:outline-2 focus:outline-blue-600"
          >
            {STAGES.map((s) => (
              <option key={s} value={s}>
                {stageLabel(s)}
              </option>
            ))}
          </select>
        </label>
      </div>

      <section aria-labelledby="profile-h" className="rounded-lg border border-slate-200 p-4">
        <div className="mb-2 flex items-center justify-between">
          <h3 id="profile-h" className="font-semibold text-slate-900">
            {t('Profil')}
          </h3>
          <Button size="sm" onClick={() => setEditing(true)}>
            {t('Redigera')}
          </Button>
        </div>
        <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[140px_1fr]">
          <dt className="text-slate-500">{t('E-post')}</dt>
          <dd>{candidate.email ?? <span className="text-slate-400">–</span>}</dd>
          <dt className="text-slate-500">LinkedIn</dt>
          <dd>
            {candidate.linkedin_url ? (
              <a href={candidate.linkedin_url} target="_blank" rel="noopener noreferrer" className="break-all text-blue-700 hover:underline">
                {candidate.linkedin_url}
                <span className="sr-only"> ({t('öppnas i ny flik')})</span>
              </a>
            ) : (
              <span className="text-slate-400">–</span>
            )}
          </dd>
          <dt className="text-slate-500">{t('Erfarenhet')}</dt>
          <dd className="whitespace-pre-line">{candidate.experience_summary || <span className="text-slate-400">–</span>}</dd>
          <dt className="text-slate-500">{t('CV-text')}</dt>
          <dd>
            {candidate.cv_text ? (
              <details>
                <summary className="cursor-pointer text-blue-700">{t('Visa CV ({count} tecken)', { count: candidate.cv_text.length })}</summary>
                <p className="mt-2 max-h-60 overflow-y-auto whitespace-pre-line rounded bg-slate-50 p-2 text-xs text-slate-700">
                  {candidate.cv_text}
                </p>
              </details>
            ) : (
              <span className="text-slate-400">{t('Ingen CV-text')}</span>
            )}
          </dd>
          {otherApps.length > 0 && (
            <>
              <dt className="text-slate-500">{t('Andra tjänster')}</dt>
              <dd className="flex flex-wrap gap-1.5">
                {otherApps.map((a) => (
                  <Badge key={a.id} tone="blue">
                    {a.job.title}: {stageLabel(a.stage)}
                  </Badge>
                ))}
              </dd>
            </>
          )}
        </dl>
      </section>

      <NextStepForm app={app} />

      <CvAnalysisPanel applicationId={app.id} hasCv={candidate.cv_text.trim().length >= 50} />

      <div className="border-t border-slate-200 pt-4">
        {!confirmRemove ? (
          <Button size="sm" variant="danger" onClick={() => setConfirmRemove(true)}>
            {t('Ta bort från tjänsten')}
          </Button>
        ) : (
          <div className="flex flex-col gap-2">
            <p className="text-sm text-slate-700">
              {t('Ta bort {name} från ”{job}”? Kandidatprofilen finns kvar.', { name: candidate.full_name, job: app.job.title })}
            </p>
            <FormError message={removeError} />
            <div className="flex gap-2">
              <Button size="sm" onClick={() => setConfirmRemove(false)}>
                {t('Avbryt')}
              </Button>
              <Button
                size="sm"
                variant="danger"
                loading={remove.isPending}
                onClick={async () => {
                  setRemoveError(null)
                  try {
                    await remove.mutateAsync(app.id)
                    toast(t('Kortet togs bort från tavlan.'))
                    onClose()
                  } catch (e) {
                    setRemoveError(toAppError(e).message)
                  }
                }}
              >
                {t('Ta bort')}
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
