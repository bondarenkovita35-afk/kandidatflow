import { useState, type FormEvent } from 'react'
import { useSaveNextStep } from '../api/hooks'
import { useToast } from '../components/Toast'
import { Button, FormError, TextField } from '../components/ui'
import { t } from '../i18n/i18n'
import { todayInStockholm } from '../lib/dates'
import { toAppError } from '../lib/errors'
import { CLOSED_STAGES, type BoardApplication } from '../lib/types'
import { fieldErrors, nextStepSchema, type FieldErrors } from '../lib/validation'
import { NextStepBadge } from './NextStepBadge'

const suggestions = () => [t('Kontakta kandidaten'), t('Boka intervju'), t('Skicka case'), t('Ta referenser'), t('Ge återkoppling')]

export function NextStepForm({ app }: { app: BoardApplication }) {
  const save = useSaveNextStep()
  const toast = useToast()
  const [values, setValues] = useState({
    next_action: app.next_action ?? '',
    next_action_due: app.next_action_due ?? '',
    next_action_done: app.next_action_done,
  })
  const [errors, setErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const today = todayInStockholm()
  const listId = `next-step-suggestions-${app.id}`

  async function submit(next: typeof values, successMessage: string) {
    if (save.isPending) return
    const parsed = nextStepSchema.safeParse(next)
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error))
      return
    }
    setErrors({})
    setFormError(null)
    try {
      await save.mutateAsync({ id: app.id, input: parsed.data })
      setValues(next)
      toast(successMessage)
    } catch (e) {
      setFormError(toAppError(e).message)
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    void submit(values, t('Nästa steg sparades.'))
  }

  return (
    <section aria-labelledby="next-h" className="rounded-lg border border-slate-200 p-4">
      <h3 id="next-h" className="font-semibold text-slate-900">
        {t('Nästa steg')}
      </h3>
      <p className="mb-3 text-xs text-slate-500">{t('En påminnelse så att ingen kandidat glöms bort. Datum gäller svensk tid.')}</p>
      <NextStepBadge app={app} today={today} />
      {CLOSED_STAGES.includes(app.stage) && app.next_action && !app.next_action_done && (
        <p className="mt-2 text-xs text-slate-500">{t('Rekryteringen är avslutad för den här tjänsten, så påminnelsen räknas inte som aktiv.')}</p>
      )}
      <form onSubmit={onSubmit} noValidate className="mt-3 flex flex-col gap-3">
        <FormError message={formError} />
        <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
          <TextField
            label={t('Åtgärd')}
            list={listId}
            maxLength={200}
            placeholder={t('t.ex. Boka intervju')}
            value={values.next_action}
            error={errors.next_action}
            onChange={(e) => setValues({ ...values, next_action: e.target.value })}
          />
          <TextField
            label={t('Datum')}
            type="date"
            value={values.next_action_due}
            error={errors.next_action_due}
            onChange={(e) => setValues({ ...values, next_action_due: e.target.value })}
          />
        </div>
        <datalist id={listId}>
          {suggestions().map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={values.next_action_done}
            onChange={(e) => setValues({ ...values, next_action_done: e.target.checked })}
            className="h-4 w-4 rounded border-slate-300"
            disabled={!values.next_action}
          />
          {t('Klar')}
        </label>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="primary" size="sm" loading={save.isPending}>
            {t('Spara nästa steg')}
          </Button>
          {app.next_action && (
            <Button
              size="sm"
              variant="ghost"
              disabled={save.isPending}
              onClick={() => void submit({ next_action: '', next_action_due: '', next_action_done: false }, t('Nästa steg togs bort.'))}
            >
              {t('Ta bort påminnelse')}
            </Button>
          )}
        </div>
      </form>
    </section>
  )
}
