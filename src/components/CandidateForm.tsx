import { useState, type FormEvent } from 'react'
import { useCreateCandidate, useUpdateCandidate } from '../api/hooks'
import { msg, t } from '../i18n/i18n'
import { toAppError } from '../lib/errors'
import type { Candidate, Job } from '../lib/types'
import { candidateSchema, fieldErrors, type FieldErrors } from '../lib/validation'
import { useToast } from './Toast'
import { Button, FormError, SelectField, TextArea, TextField } from './ui'

export function CandidateForm({
  candidate,
  openJobs,
  defaultJobId,
  onDone,
}: {
  candidate: Candidate | null
  openJobs: Job[]
  defaultJobId?: string
  onDone: () => void
}) {
  const create = useCreateCandidate()
  const update = useUpdateCandidate()
  const toast = useToast()
  const pending = create.isPending || update.isPending
  const [values, setValues] = useState({
    full_name: candidate?.full_name ?? '',
    email: candidate?.email ?? '',
    linkedin_url: candidate?.linkedin_url ?? '',
    experience_summary: candidate?.experience_summary ?? '',
    cv_text: candidate?.cv_text ?? '',
  })
  const [jobId, setJobId] = useState(defaultJobId && openJobs.some((j) => j.id === defaultJobId) ? defaultJobId : '')
  const [errors, setErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<string | null>(null)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (pending) return
    const parsed = candidateSchema.safeParse(values)
    const errs: FieldErrors = parsed.success ? {} : fieldErrors(parsed.error)
    if (!candidate && !jobId) errs.job_id = t(msg('Välj vilken tjänst kandidaten söker.'))
    if (!parsed.success || Object.keys(errs).length > 0) {
      setErrors(errs)
      return
    }
    setErrors({})
    setFormError(null)
    try {
      if (candidate) {
        await update.mutateAsync({ id: candidate.id, input: parsed.data })
        toast(t('Kandidaten sparades.'))
      } else {
        await create.mutateAsync({ input: parsed.data, jobId })
        toast(t('Kandidaten lades till i kolumnen Ny.'))
      }
      onDone()
    } catch (err) {
      setFormError(toAppError(err).message)
    }
  }

  const set = (key: keyof typeof values) => (e: { target: { value: string } }) =>
    setValues((v) => ({ ...v, [key]: e.target.value }))

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <FormError message={formError} />
      {!candidate && (
        <SelectField label={t('Tjänst')} required value={jobId} error={errors.job_id} onChange={(e) => setJobId(e.target.value)}>
          <option value="">{t('Välj tjänst…')}</option>
          {openJobs.map((j) => (
            <option key={j.id} value={j.id}>
              {j.title}
            </option>
          ))}
        </SelectField>
      )}
      <TextField label={t('Namn')} required maxLength={120} value={values.full_name} error={errors.full_name} onChange={set('full_name')} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label={t('E-post')} type="email" maxLength={254} value={values.email} error={errors.email} onChange={set('email')} />
        <TextField
          label="LinkedIn"
          type="url"
          maxLength={300}
          placeholder="https://www.linkedin.com/in/…"
          value={values.linkedin_url}
          error={errors.linkedin_url}
          onChange={set('linkedin_url')}
        />
      </div>
      <TextArea
        label={t('Kort om erfarenheten')}
        rows={3}
        maxLength={2000}
        value={values.experience_summary}
        error={errors.experience_summary}
        onChange={set('experience_summary')}
      />
      <TextArea
        label={t('CV-text')}
        rows={8}
        maxLength={20000}
        hint={t('Klistra in CV:t som text. Används av AI-analysen. Kontaktuppgifter filtreras bort innan texten skickas, men undvik känsliga personuppgifter.')}
        value={values.cv_text}
        error={errors.cv_text}
        onChange={set('cv_text')}
      />
      <div className="flex justify-end gap-2">
        <Button onClick={onDone}>{t('Avbryt')}</Button>
        <Button type="submit" variant="primary" loading={pending}>
          {candidate ? t('Spara') : t('Lägg till kandidat')}
        </Button>
      </div>
    </form>
  )
}
