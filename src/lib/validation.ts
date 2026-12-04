import { z } from 'zod'
import { msg, t } from '../i18n/i18n'
import { isValidIsoDate } from './dates'

// Client-side validation mirrors the database constraints, which remain the
// authoritative server-side boundary.

const requiredText = (min: number, max: number, label: string) =>
  z
    .string()
    .transform((s) => s.trim())
    .pipe(
      z
        .string()
        .min(min, { error: () => t('{label} måste vara minst {min} tecken.', { label: t(label), min }) })
        .max(max, { error: () => t('{label} får vara högst {max} tecken.', { label: t(label), max }) }),
    )

const optionalText = (max: number, label: string) =>
  z.string().max(max, { error: () => t('{label} får vara högst {max} tecken.', { label: t(label), max }) })

export const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
export const LINKEDIN_RE = /^https:\/\/([a-z0-9-]+\.)?linkedin\.com\/[^\s<>"]*$/i

const optionalEmail = z
  .string()
  .transform((s) => s.trim())
  .refine((s) => s === '' || (s.length <= 254 && EMAIL_RE.test(s)), { error: () => t('Ange en giltig e-postadress.') })

const optionalLinkedIn = z
  .string()
  .transform((s) => s.trim())
  .refine(
    (s) => s === '' || (s.length <= 300 && LINKEDIN_RE.test(s)),
    { error: () => t('Ange en LinkedIn-länk som börjar med https://www.linkedin.com/') },
  )

export const jobSchema = z.object({
  title: requiredText(2, 150, msg('Titeln')),
  description: optionalText(5000, msg('Beskrivningen')),
  requirements: optionalText(5000, msg('Kraven')),
})
export type JobInput = z.infer<typeof jobSchema>

export const candidateSchema = z.object({
  full_name: requiredText(2, 120, msg('Namnet')),
  email: optionalEmail,
  linkedin_url: optionalLinkedIn,
  experience_summary: optionalText(2000, msg('Erfarenhetssammanfattningen')),
  cv_text: optionalText(20000, msg('CV-texten')),
})
export type CandidateInput = z.infer<typeof candidateSchema>

export const nextStepSchema = z
  .object({
    next_action: z.string().transform((s) => s.trim()),
    next_action_due: z.string().transform((s) => s.trim()),
    next_action_done: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if (v.next_action !== '' && (v.next_action.length < 2 || v.next_action.length > 200)) {
      ctx.addIssue({ code: 'custom', path: ['next_action'], message: t('Åtgärden ska vara 2–200 tecken.') })
    }
    if (v.next_action_due !== '' && !isValidIsoDate(v.next_action_due)) {
      ctx.addIssue({ code: 'custom', path: ['next_action_due'], message: t('Ange ett giltigt datum.') })
    }
    if (v.next_action === '' && v.next_action_due !== '') {
      ctx.addIssue({ code: 'custom', path: ['next_action'], message: t('Ange en åtgärd för datumet.') })
    }
  })
export type NextStepInput = z.infer<typeof nextStepSchema>

export const organizationSchema = z.object({
  name: requiredText(2, 120, msg('Namnet')),
})

export const newUserSchema = z
  .object({
    full_name: requiredText(2, 120, msg('Namnet')),
    email: z
      .string()
      .transform((s) => s.trim().toLowerCase())
      .refine((s) => s.length <= 254 && EMAIL_RE.test(s), { error: () => t('Ange en giltig e-postadress.') }),
    password: z
      .string()
      .min(10, { error: () => t('Lösenordet måste vara minst 10 tecken.') })
      .max(72, { error: () => t('Lösenordet får vara högst 72 tecken.') }),
    role: z.enum(['admin', 'customer']),
    organization_id: z.string(),
  })
  .superRefine((v, ctx) => {
    if (v.role === 'customer' && !v.organization_id) {
      ctx.addIssue({ code: 'custom', path: ['organization_id'], message: t('Välj en organisation.') })
    }
  })
export type NewUserInput = z.infer<typeof newUserSchema>

export type FieldErrors = Partial<Record<string, string>>

export function fieldErrors(error: z.ZodError): FieldErrors {
  const out: FieldErrors = {}
  for (const issue of error.issues) {
    const key = issue.path.join('.')
    if (!out[key]) out[key] = issue.message
  }
  return out
}

/** Generates a random password for new accounts (shown once to the admin). */
export function generatePassword(length = 16): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'
  const bytes = new Uint32Array(length)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('')
}
