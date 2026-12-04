import { useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useBoard, useJobs, useSaveJob, useSetJobStatus } from '../api/hooks'
import { useToast } from '../components/Toast'
import { Badge, Button, Dialog, EmptyState, ErrorState, FormError, PageLoader, TextArea, TextField } from '../components/ui'
import { t } from '../i18n/i18n'
import { toAppError } from '../lib/errors'
import type { Job } from '../lib/types'
import { fieldErrors, jobSchema, type FieldErrors } from '../lib/validation'

export function JobsPage() {
  const jobs = useJobs()
  const board = useBoard()
  const setStatus = useSetJobStatus()
  const toast = useToast()
  const [tab, setTab] = useState<'open' | 'archived'>('open')
  const [editing, setEditing] = useState<Job | 'new' | null>(null)

  const counts = useMemo(() => {
    const map = new Map<string, number>()
    for (const a of board.data ?? []) map.set(a.job_id, (map.get(a.job_id) ?? 0) + 1)
    return map
  }, [board.data])

  const visible = (jobs.data ?? []).filter((j) => j.status === tab)

  async function toggleArchive(job: Job) {
    const status = job.status === 'open' ? 'archived' : 'open'
    try {
      await setStatus.mutateAsync({ id: job.id, status })
      toast(status === 'archived' ? t('”{title}” arkiverades.', { title: job.title }) : t('”{title}” öppnades igen.', { title: job.title }))
    } catch (e) {
      toast(toAppError(e).message, 'error')
    }
  }

  return (
    <section aria-labelledby="jobs-title">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 id="jobs-title" className="text-xl font-semibold text-slate-900">
          {t('Tjänster')}
        </h1>
        <div role="tablist" aria-label={t('Status')} className="flex rounded-md border border-slate-300 bg-white p-0.5">
          {(['open', 'archived'] as const).map((s) => (
            <button
              key={s}
              role="tab"
              aria-selected={tab === s}
              onClick={() => setTab(s)}
              className={`rounded px-3 py-1 text-sm font-medium focus-visible:outline-2 focus-visible:outline-blue-600 ${
                tab === s ? 'bg-blue-700 text-white' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              {s === 'open' ? t('Öppna') : t('Arkiverade')}
            </button>
          ))}
        </div>
        <Button variant="primary" className="ml-auto" onClick={() => setEditing('new')}>
          {t('+ Ny tjänst')}
        </Button>
      </div>

      {jobs.isPending ? (
        <PageLoader />
      ) : jobs.isError ? (
        <ErrorState message={toAppError(jobs.error).message} onRetry={() => void jobs.refetch()} />
      ) : visible.length === 0 ? (
        <EmptyState title={tab === 'open' ? t('Inga öppna tjänster ännu') : t('Inga arkiverade tjänster')}>
          {tab === 'open' && t('Skapa en tjänst för att kunna lägga till kandidater.')}
        </EmptyState>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {visible.map((job) => (
            <li key={job.id} className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-start gap-2">
                <h2 className="font-semibold text-slate-900">{job.title}</h2>
                {job.status === 'archived' && <Badge>{t('Arkiverad')}</Badge>}
              </div>
              <p className="line-clamp-3 text-sm whitespace-pre-line text-slate-600">
                {job.description || <span className="italic text-slate-400">{t('Ingen beskrivning')}</span>}
              </p>
              <p className="text-sm text-slate-700">
                <Link to={`/?jobb=${job.id}`} className="text-blue-700 underline-offset-2 hover:underline">
                  {t('{count} kandidater', { count: counts.get(job.id) ?? 0 })}
                </Link>
              </p>
              <div className="mt-auto flex gap-2 pt-1">
                <Button size="sm" onClick={() => setEditing(job)}>
                  {t('Redigera')}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => void toggleArchive(job)} disabled={setStatus.isPending}>
                  {job.status === 'open' ? t('Arkivera') : t('Öppna igen')}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={editing !== null} onClose={() => setEditing(null)} title={editing === 'new' ? t('Ny tjänst') : t('Redigera tjänst')} wide>
        {editing !== null && <JobForm job={editing === 'new' ? null : editing} onDone={() => setEditing(null)} />}
      </Dialog>
    </section>
  )
}

function JobForm({ job, onDone }: { job: Job | null; onDone: () => void }) {
  const save = useSaveJob()
  const toast = useToast()
  const [values, setValues] = useState({
    title: job?.title ?? '',
    description: job?.description ?? '',
    requirements: job?.requirements ?? '',
  })
  const [errors, setErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<string | null>(null)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (save.isPending) return
    const parsed = jobSchema.safeParse(values)
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error))
      return
    }
    setErrors({})
    setFormError(null)
    try {
      await save.mutateAsync({ id: job?.id, input: parsed.data })
      toast(job ? t('Tjänsten sparades.') : t('Tjänsten skapades.'))
      onDone()
    } catch (err) {
      // Keep the entered values so nothing is lost.
      setFormError(toAppError(err).message)
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <FormError message={formError} />
      <TextField
        label={t('Titel')}
        required
        maxLength={150}
        value={values.title}
        error={errors.title}
        onChange={(e) => setValues({ ...values, title: e.target.value })}
      />
      <TextArea
        label={t('Beskrivning')}
        rows={5}
        maxLength={5000}
        value={values.description}
        error={errors.description}
        onChange={(e) => setValues({ ...values, description: e.target.value })}
      />
      <TextArea
        label={t('Krav')}
        rows={5}
        maxLength={5000}
        hint={t('Ett krav per rad fungerar bäst, även för AI-analysen av CV.')}
        value={values.requirements}
        error={errors.requirements}
        onChange={(e) => setValues({ ...values, requirements: e.target.value })}
      />
      <div className="flex justify-end gap-2">
        <Button onClick={onDone}>{t('Avbryt')}</Button>
        <Button type="submit" variant="primary" loading={save.isPending}>
          {job ? t('Spara') : t('Skapa tjänst')}
        </Button>
      </div>
    </form>
  )
}
