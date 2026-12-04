import { DndContext, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useBoard, useJobs, useSetStage } from '../api/hooks'
import { ApplicationDetail } from '../board/ApplicationDetail'
import { NextStepBadge } from '../board/NextStepBadge'
import { CandidateForm } from '../components/CandidateForm'
import { useToast } from '../components/Toast'
import { Button, Dialog, EmptyState, ErrorState, PageLoader, SelectField, TextField } from '../components/ui'
import { locale, t } from '../i18n/i18n'
import { todayInStockholm } from '../lib/dates'
import { toAppError } from '../lib/errors'
import { matchesReminderFilter, type ReminderFilter } from '../lib/reminders'
import { isStage, stageLabel, STAGES, type BoardApplication, type Stage } from '../lib/types'

export function BoardPage() {
  const board = useBoard()
  const jobs = useJobs()
  const setStage = useSetStage()
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const [openId, setOpenId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)

  // Filters live in the URL so they survive a page reload and can be shared.
  const jobFilter = params.get('jobb') ?? ''
  const nameFilter = params.get('namn') ?? ''
  const reminderParam = params.get('paminnelse')
  const reminderFilter: ReminderFilter | null = reminderParam === 'idag' || reminderParam === 'forsenade' ? reminderParam : null

  function setParam(key: string, value: string) {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (value) next.set(key, value)
        else next.delete(key)
        return next
      },
      { replace: true },
    )
  }

  const openJobs = useMemo(() => (jobs.data ?? []).filter((j) => j.status === 'open'), [jobs.data])
  const selectedArchivedJob = (jobs.data ?? []).find((j) => j.id === jobFilter && j.status === 'archived')
  const today = todayInStockholm()

  const filtered = useMemo(() => {
    const loc = locale()
    const q = nameFilter.trim().toLocaleLowerCase(loc)
    return (board.data ?? []).filter((a) => {
      // Archived jobs are hidden from the board unless explicitly selected.
      if (jobFilter ? a.job_id !== jobFilter : a.job.status !== 'open') return false
      if (q && !a.candidate.full_name.toLocaleLowerCase(loc).includes(q)) return false
      return matchesReminderFilter(a, reminderFilter, today)
    })
  }, [board.data, jobFilter, nameFilter, reminderFilter, today])

  const byStage = useMemo(() => {
    const map = new Map<Stage, BoardApplication[]>(STAGES.map((s) => [s, []]))
    for (const a of filtered) map.get(a.stage)?.push(a)
    return map
  }, [filtered])

  const hasFilters = Boolean(jobFilter || nameFilter || reminderFilter)
  const openApp = (board.data ?? []).find((a) => a.id === openId) ?? null

  async function moveTo(app: BoardApplication, stage: Stage) {
    if (app.stage === stage) return
    try {
      await setStage.mutateAsync({ id: app.id, stage })
      toast(t('{name} flyttades till {stage}.', { name: app.candidate.full_name, stage: stageLabel(stage) }))
    } catch (e) {
      toast(t('Kunde inte flytta kortet: {error}', { error: toAppError(e).message }), 'error')
    }
  }

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))
  function onDragEnd(e: DragEndEvent) {
    const app = (board.data ?? []).find((a) => a.id === e.active.id)
    const target = e.over?.id
    if (app && isStage(target)) void moveTo(app, target)
  }

  return (
    <section aria-labelledby="board-title">
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <h1 id="board-title" className="mr-2 text-xl font-semibold text-slate-900">
          {t('Rekryteringstavla')}
        </h1>
        <div className="w-full sm:w-56">
          <SelectField label={t('Tjänst')} value={jobFilter} onChange={(e) => setParam('jobb', e.target.value)} disabled={jobs.isError}>
            <option value="">{t('Alla öppna tjänster')}</option>
            {openJobs.map((j) => (
              <option key={j.id} value={j.id}>
                {j.title}
              </option>
            ))}
            {selectedArchivedJob && <option value={selectedArchivedJob.id}>{selectedArchivedJob.title} ({t('arkiverad')})</option>}
          </SelectField>
        </div>
        <div className="w-full sm:w-56">
          <TextField label={t('Kandidatnamn')} type="search" value={nameFilter} onChange={(e) => setParam('namn', e.target.value)} />
        </div>
        <fieldset className="flex items-center gap-1">
          <legend className="sr-only">{t('Påminnelser')}</legend>
          {(
            [
              ['', t('Alla')],
              ['idag', t('Idag')],
              ['forsenade', t('Försenade')],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value || 'alla'}
              type="button"
              aria-pressed={(reminderFilter ?? '') === value}
              onClick={() => setParam('paminnelse', value)}
              className={`rounded-md border px-3 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-blue-600 ${
                (reminderFilter ?? '') === value
                  ? 'border-blue-700 bg-blue-700 text-white'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {label}
            </button>
          ))}
        </fieldset>
        {hasFilters && (
          <Button variant="ghost" onClick={() => setParams({}, { replace: true })}>
            {t('Rensa filter')}
          </Button>
        )}
        <Button variant="primary" className="ml-auto" onClick={() => setCreating(true)}>
          {t('+ Ny kandidat')}
        </Button>
      </div>

      {board.isPending || jobs.isPending ? (
        <PageLoader />
      ) : board.isError ? (
        <ErrorState message={toAppError(board.error).message} onRetry={() => void board.refetch()} />
      ) : jobs.isError ? (
        // Without the job list we can't tell "no open jobs" from "jobs failed to load", so
        // show the error instead of an empty board or an empty job filter.
        <div data-testid="jobs-load-error">
          <ErrorState
            message={t('Tjänsterna kunde inte hämtas: {error}', { error: toAppError(jobs.error).message })}
            onRetry={() => void jobs.refetch()}
          />
        </div>
      ) : (board.data ?? []).length === 0 ? (
        <EmptyState title={t('Tavlan är tom')}>
          {openJobs.length === 0 ? (
            <>
              {t('Börja med att')} <Link to="/jobb" className="text-blue-700 underline">{t('skapa en tjänst')}</Link>
              {t(', lägg sedan till kandidater.')}
            </>
          ) : (
            t('Lägg till en kandidat så hamnar hen i kolumnen Ny.')
          )}
        </EmptyState>
      ) : (
        <>
          <p className="sr-only" aria-live="polite">
            {t('{count} kandidatkort visas', { count: filtered.length })}
          </p>
          {filtered.length === 0 && (
            <div className="mb-3">
              <EmptyState title={t('Inga kandidater matchar filtren')}>
                <Button size="sm" onClick={() => setParams({}, { replace: true })}>
                  {t('Rensa filter')}
                </Button>
              </EmptyState>
            </div>
          )}
          <DndContext sensors={sensors} onDragEnd={onDragEnd}>
            <div className="-mx-4 overflow-x-auto px-4 pb-2">
              <div className="grid min-w-[1100px] grid-cols-6 gap-3">
                {STAGES.map((stage) => (
                  <Column key={stage} stage={stage} apps={byStage.get(stage) ?? []} today={today} onOpen={setOpenId} onMove={moveTo} />
                ))}
              </div>
            </div>
          </DndContext>
        </>
      )}

      <Dialog open={openApp !== null} onClose={() => setOpenId(null)} title={openApp?.candidate.full_name ?? ''} wide>
        {openApp && <ApplicationDetail app={openApp} onMove={moveTo} onClose={() => setOpenId(null)} />}
      </Dialog>

      <Dialog open={creating} onClose={() => setCreating(false)} title={t('Ny kandidat')} wide>
        {creating &&
          (jobs.isError ? (
            <ErrorState
              message={t('Tjänsterna kunde inte hämtas: {error}', { error: toAppError(jobs.error).message })}
              onRetry={() => void jobs.refetch()}
            />
          ) : openJobs.length === 0 ? (
            <EmptyState title={t('Det finns ingen öppen tjänst')}>
              <Link to="/jobb" className="text-blue-700 underline">{t('Skapa en tjänst först')}</Link>
            </EmptyState>
          ) : (
            <CandidateForm candidate={null} openJobs={openJobs} defaultJobId={jobFilter} onDone={() => setCreating(false)} />
          ))}
      </Dialog>
    </section>
  )
}

function Column({
  stage,
  apps,
  today,
  onOpen,
  onMove,
}: {
  stage: Stage
  apps: BoardApplication[]
  today: string
  onOpen: (id: string) => void
  onMove: (app: BoardApplication, stage: Stage) => Promise<void>
}) {
  const { setNodeRef, isOver } = useDroppable({ id: stage })
  const headingId = `col-${stage}`
  return (
    <section
      ref={setNodeRef}
      aria-labelledby={headingId}
      data-testid={`column-${stage}`}
      className={`flex min-h-[200px] flex-col rounded-lg border p-2 ${isOver ? 'border-blue-400 bg-blue-50' : 'border-slate-200 bg-slate-100/70'}`}
    >
      <h2 id={headingId} className="mb-2 flex items-center justify-between px-1 text-sm font-semibold text-slate-700">
        {stageLabel(stage)}
        <span className="rounded-full bg-white px-2 text-xs font-medium text-slate-600">{apps.length}</span>
      </h2>
      <ul className="flex flex-col gap-2">
        {apps.map((a) => (
          <Card key={a.id} app={a} today={today} onOpen={onOpen} onMove={onMove} />
        ))}
      </ul>
    </section>
  )
}

function Card({
  app,
  today,
  onOpen,
  onMove,
}: {
  app: BoardApplication
  today: string
  onOpen: (id: string) => void
  onMove: (app: BoardApplication, stage: Stage) => Promise<void>
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: app.id })
  const style = transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` } : undefined
  // Drag handle attributes are applied to the card body, but the real accessible
  // controls are the name button and the stage <select>.
  const dragAttrs = { ...attributes, role: undefined, tabIndex: undefined }
  return (
    <li
      ref={setNodeRef}
      style={style}
      data-testid="candidate-card"
      className={`rounded-md border border-slate-200 bg-white p-2.5 shadow-sm ${isDragging ? 'z-10 opacity-80 shadow-lg' : ''}`}
      {...dragAttrs}
      {...listeners}
    >
      <button
        type="button"
        onClick={() => onOpen(app.id)}
        className="text-left text-sm font-semibold text-slate-900 hover:text-blue-800 hover:underline focus-visible:outline-2 focus-visible:outline-blue-600"
      >
        {app.candidate.full_name}
      </button>
      <p className="truncate text-xs text-slate-500" title={app.job.title}>
        {app.job.title}
      </p>
      <NextStepBadge app={app} today={today} />
      <label className="mt-2 block">
        <span className="sr-only">{t('Etapp för {name}', { name: app.candidate.full_name })}</span>
        <select
          value={app.stage}
          onChange={(e) => {
            if (isStage(e.target.value)) void onMove(app, e.target.value)
          }}
          onPointerDown={(e) => e.stopPropagation()}
          className="w-full rounded border border-slate-300 bg-slate-50 px-1.5 py-1 text-xs text-slate-700 focus:outline-2 focus:outline-blue-600"
        >
          {STAGES.map((s) => (
            <option key={s} value={s}>
              {stageLabel(s)}
            </option>
          ))}
        </select>
      </label>
    </li>
  )
}
