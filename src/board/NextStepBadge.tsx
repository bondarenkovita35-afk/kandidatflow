import { t } from '../i18n/i18n'
import { formatIsoDate } from '../lib/dates'
import { reminderState } from '../lib/reminders'
import type { Application } from '../lib/types'

type Fields = Pick<Application, 'stage' | 'next_action' | 'next_action_due' | 'next_action_done'>

export function NextStepBadge({ app, today }: { app: Fields; today: string }) {
  const state = reminderState(app, today)
  if (state === 'none') return null

  const date = app.next_action_due ? formatIsoDate(app.next_action_due, today) : null
  const tone =
    state === 'overdue'
      ? 'border-red-200 bg-red-50 text-red-800'
      : state === 'today'
        ? 'border-amber-200 bg-amber-50 text-amber-900'
        : state === 'done' || state === 'inactive'
          ? 'border-slate-200 bg-slate-50 text-slate-500'
          : 'border-blue-100 bg-blue-50/60 text-slate-700'
  const status =
    state === 'overdue'
      ? t('Försenad')
      : state === 'today'
        ? t('Idag')
        : state === 'done'
          ? t('Klar')
          : state === 'inactive'
            ? t('Ej aktiv')
            : null

  return (
    <div className={`mt-2 rounded border px-2 py-1 text-xs ${tone}`} data-testid="next-step" data-state={state}>
      <span className={state === 'done' ? 'line-through' : 'font-medium'}>{app.next_action}</span>
      {(date || status) && (
        <span className="block">
          {status && <strong className="font-semibold">{status}</strong>}
          {status && date ? ' · ' : ''}
          {date}
        </span>
      )}
    </div>
  )
}
