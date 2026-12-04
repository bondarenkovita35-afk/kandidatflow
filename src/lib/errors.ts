import { msg, t } from '../i18n/i18n'
import { FunctionsFetchError, FunctionsHttpError, FunctionsRelayError } from '@supabase/supabase-js'

export class AppError extends Error {
  code: string
  fields?: Record<string, string>
  constructor(message: string, code = 'error', fields?: Record<string, string>) {
    super(message)
    this.code = code
    this.fields = fields
  }
}

interface PgLikeError {
  code?: string
  message?: string
  details?: string | null
  hint?: string | null
}

const CONSTRAINT_MESSAGES: Record<string, string> = {
  applications_candidate_job_unique: msg('Kandidaten är redan kopplad till den här tjänsten.'),
  applications_candidate_same_org: msg('Kandidaten och tjänsten måste tillhöra samma organisation.'),
  applications_job_same_org: msg('Kandidaten och tjänsten måste tillhöra samma organisation.'),
  organizations_name_unique: msg('Det finns redan en organisation med det namnet.'),
  candidates_email_format: msg('Ange en giltig e-postadress.'),
  candidates_linkedin_format: msg('Ange en giltig LinkedIn-länk (https://www.linkedin.com/...).'),
}

export function isNetworkError(error: unknown): boolean {
  if (error instanceof FunctionsFetchError) return true
  if (error instanceof TypeError && /fetch|network|load failed/i.test(error.message)) return true
  const text = (error as PgLikeError | null)?.message ?? ''
  return /failed to fetch|networkerror|load failed/i.test(text)
}

export function isAuthExpiredError(error: unknown): boolean {
  const e = error as PgLikeError | null
  return e?.code === 'PGRST301' || e?.code === 'PGRST303' || /jwt expired/i.test(e?.message ?? '')
}

/** Converts Supabase/PostgREST errors into user-facing messages in the current UI language. */
export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error
  if (isNetworkError(error)) {
    return new AppError(t('Kunde inte nå servern. Kontrollera anslutningen och försök igen.'), 'network')
  }
  if (isAuthExpiredError(error)) {
    return new AppError(t('Din session har gått ut. Logga in igen.'), 'session_expired')
  }
  const e = (error ?? {}) as PgLikeError
  const text = `${e.message ?? ''} ${e.details ?? ''}`
  for (const [constraint, message] of Object.entries(CONSTRAINT_MESSAGES)) {
    if (text.includes(constraint)) return new AppError(t(message), constraint)
  }
  switch (e.code) {
    case '23505':
      return new AppError(t('Posten finns redan.'), 'duplicate')
    case '23514':
      return new AppError(t('Ett eller flera fält har ogiltigt värde.'), 'check_violation')
    case '23503':
      return new AppError(t('Den kopplade posten finns inte eller är inte åtkomlig.'), 'foreign_key')
    case '42501':
      return new AppError(t('Du saknar behörighet för den här åtgärden.'), 'forbidden')
    case 'PGRST116':
      return new AppError(t('Posten hittades inte eller så saknar du behörighet.'), 'not_found')
  }
  return new AppError(t('Något gick fel. Försök igen.'), e.code ?? 'unknown')
}

/** Reads the structured error our Edge Functions return. */
export async function toFunctionError(error: unknown): Promise<AppError> {
  if (error instanceof FunctionsHttpError) {
    try {
      const body = (await error.context.json()) as {
        error?: { code?: string; message?: string; fields?: Array<{ path: string; message: string }> }
      }
      if (body.error?.message) {
        const fields = body.error.fields
          ? Object.fromEntries(body.error.fields.map((f) => [f.path, t(f.message)]))
          : undefined
        return new AppError(t(body.error.message), body.error.code ?? 'function_error', fields)
      }
    } catch {
      // fall through
    }
    return new AppError(t('Serverfunktionen returnerade ett fel.'), 'function_error')
  }
  if (error instanceof FunctionsRelayError || error instanceof FunctionsFetchError) {
    return new AppError(t('Kunde inte nå serverfunktionen. Försök igen.'), 'network')
  }
  return toAppError(error)
}
