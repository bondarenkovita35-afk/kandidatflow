import { useAiStatus, useCvAnalyses, useRunCvAnalysis } from '../api/hooks'
import { Badge, Button, ErrorState, FormError, Spinner } from '../components/ui'
import { t } from '../i18n/i18n'
import { requirementStatus } from '../lib/analysis'
import { formatTimestamp } from '../lib/dates'
import { toAppError } from '../lib/errors'
import type { CvAnalysis } from '../lib/types'

export function CvAnalysisPanel({ applicationId, hasCv }: { applicationId: string; hasCv: boolean }) {
  const status = useAiStatus()
  const analyses = useCvAnalyses(applicationId)
  const run = useRunCvAnalysis()
  const latest = analyses.data?.[0] ?? null
  const configured = status.data?.configured === true

  return (
    <section aria-labelledby="ai-h" className="rounded-lg border border-violet-200 bg-violet-50/40 p-4">
      <div className="mb-1 flex flex-wrap items-center gap-2">
        <h3 id="ai-h" className="font-semibold text-slate-900">
          {t('AI-stöd: CV mot tjänstens krav')}
        </h3>
        <Badge tone="amber">{t('Beslutsstöd – inte ett beslut')}</Badge>
      </div>
      <p className="mb-3 text-xs text-slate-600">
        {t('AI jämför CV-texten med kraven och föreslår intervjufrågor. Ingen poäng, ingen rangordning och inga automatiska beslut.')}{' '}
        {t('Kandidatens namn, e-postadresser, telefonnummer och länkar filtreras bort innan texten skickas, men filtreringen kan missa uppgifter. Klistra inte in känsliga personuppgifter i CV-texten. Kontrollera alltid resultatet själv.')}
      </p>

      {status.isPending ? (
        <Spinner small label={t('Kontrollerar AI-tjänsten…')} />
      ) : status.isError ? (
        <ErrorState message={t('AI-statusen kunde inte hämtas: {error}', { error: toAppError(status.error).message })} onRetry={() => void status.refetch()} />
      ) : !configured ? (
        <p className="rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700" data-testid="ai-not-configured">
          {t('AI-funktionen är inte konfigurerad på servern ännu. Övriga funktioner fungerar som vanligt.')}
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          {!hasCv && <p className="text-sm text-slate-700">{t('Lägg till CV-text (minst 50 tecken) på kandidaten för att kunna köra analysen.')}</p>}
          <div className="flex items-center gap-2">
            <Button variant="primary" size="sm" loading={run.isPending} disabled={!hasCv} onClick={() => run.mutate(applicationId)}>
              {latest ? t('Analysera igen') : t('Analysera CV')}
            </Button>
            {run.isPending && <span className="text-xs text-slate-600">{t('Det kan ta upp till en halv minut…')}</span>}
          </div>
          <FormError message={run.isError ? toAppError(run.error).message : null} />
        </div>
      )}

      {analyses.isError && <FormError message={toAppError(analyses.error).message} />}
      {latest && <AnalysisResult analysis={latest} />}
    </section>
  )
}

function AnalysisResult({ analysis }: { analysis: CvAnalysis }) {
  const r = analysis.result
  return (
    <div className="mt-4 flex flex-col gap-4 text-sm" data-testid="ai-result">
      <p className="text-xs text-slate-500">
        {t('Genererad {time} · {model}. AI kan ha fel – verifiera mot CV:t.', {
          time: formatTimestamp(analysis.created_at),
          model: analysis.model,
        })}
      </p>
      <div>
        <h4 className="font-semibold text-slate-800">{t('Sammanfattning av relevant erfarenhet')}</h4>
        <p className="mt-1 whitespace-pre-line text-slate-700">{r.summary}</p>
      </div>
      <div>
        <h4 className="font-semibold text-slate-800">{t('Krav som AI kopplade till CV-texten')}</h4>
        {r.matched_requirements.length === 0 ? (
          <p className="mt-1 text-slate-500">{t('Inga krav kunde kopplas till citat i texten.')}</p>
        ) : (
          <ul className="mt-1 flex flex-col gap-2">
            {r.matched_requirements.map((m, i) => {
              // A requirement is only shown as supported when at least one quote was found
              // verbatim in the CV. Otherwise it is an unconfirmed AI claim.
              const supported = requirementStatus(m.evidence) === 'supported'
              return (
                <li
                  key={i}
                  data-testid="ai-requirement"
                  data-status={supported ? 'supported' : 'needs_review'}
                  className={`rounded-md border bg-white p-2 ${supported ? 'border-green-200' : 'border-amber-300'}`}
                >
                  <p className={`font-medium ${supported ? 'text-green-900' : 'text-amber-950'}`}>
                    {supported ? (
                      <>
                        <span aria-hidden="true">✓ </span>
                        <span className="sr-only">{t('Stöds av citat:')} </span>
                      </>
                    ) : (
                      <Badge tone="amber">{t('Kräver kontroll')}</Badge>
                    )}{' '}
                    {m.requirement}
                  </p>
                  {!supported && (
                    <p className="mt-1 text-xs text-amber-900">
                      {t('Inget av AI:s citat hittades ordagrant i CV:t. Kontrollera själv om kravet uppfylls.')}
                    </p>
                  )}
                  <ul className="mt-1 flex flex-col gap-1">
                    {m.evidence.map((ev, j) => (
                      <li key={j} className="text-xs text-slate-600">
                        <q className="italic">{ev.quote}</q>{' '}
                        {!ev.verified && <Badge tone="amber">{t('Citatet hittades inte ordagrant i CV:t')}</Badge>}
                      </li>
                    ))}
                  </ul>
                </li>
              )
            })}
          </ul>
        )}
      </div>
      <div>
        <h4 className="font-semibold text-slate-800">{t('Krav som inte hittades i den angivna texten')}</h4>
        {r.not_found_requirements.length === 0 ? (
          <p className="mt-1 text-slate-500">–</p>
        ) : (
          <ul className="mt-1 list-disc pl-5 text-slate-700">
            {r.not_found_requirements.map((req, i) => (
              <li key={i}>{req}</li>
            ))}
          </ul>
        )}
        <p className="mt-1 text-xs text-slate-500">
          {t('Betyder inte att kandidaten saknar kompetensen – bara att den inte framgår av texten.')}
        </p>
      </div>
      <div>
        <h4 className="font-semibold text-slate-800">{t('Förslag på intervjufrågor')}</h4>
        <ol className="mt-1 list-decimal pl-5 text-slate-700">
          {r.interview_questions.map((q, i) => (
            <li key={i}>{q}</li>
          ))}
        </ol>
      </div>
    </div>
  )
}
