import { useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useAddApplication, useCandidates, useDeleteCandidate, useJobs } from '../api/hooks'
import { CandidateForm } from '../components/CandidateForm'
import { useToast } from '../components/Toast'
import { Badge, Button, Dialog, EmptyState, ErrorState, FormError, PageLoader, SelectField, TextField } from '../components/ui'
import { toAppError } from '../lib/errors'
import { STAGE_LABELS, type CandidateWithApplications } from '../lib/types'

export function CandidatesPage() {
  const candidates = useCandidates()
  const jobs = useJobs()
  const [search, setSearch] = useState('')
  const [dialog, setDialog] = useState<
    | { kind: 'new' }
    | { kind: 'edit'; candidate: CandidateWithApplications }
    | { kind: 'link'; candidate: CandidateWithApplications }
    | { kind: 'delete'; candidate: CandidateWithApplications }
    | null
  >(null)

  const openJobs = useMemo(() => (jobs.data ?? []).filter((j) => j.status === 'open'), [jobs.data])
  const q = search.trim().toLocaleLowerCase('sv')
  const visible = (candidates.data ?? []).filter((c) => !q || c.full_name.toLocaleLowerCase('sv').includes(q))

  return (
    <section aria-labelledby="cand-title">
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <h1 id="cand-title" className="text-xl font-semibold text-slate-900">
          Kandidater
        </h1>
        <div className="w-full sm:w-64">
          <TextField label="Sök på namn" type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Button variant="primary" className="ml-auto" onClick={() => setDialog({ kind: 'new' })} disabled={jobs.isPending}>
          + Ny kandidat
        </Button>
      </div>

      {candidates.isPending ? (
        <PageLoader />
      ) : candidates.isError ? (
        <ErrorState message={toAppError(candidates.error).message} onRetry={() => void candidates.refetch()} />
      ) : visible.length === 0 ? (
        <EmptyState title={q ? 'Inga kandidater matchar sökningen' : 'Inga kandidater ännu'}>
          {!q && 'Lägg till en kandidat och koppla hen till en tjänst.'}
        </EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th scope="col" className="px-4 py-2.5">Namn</th>
                <th scope="col" className="px-4 py-2.5">Kontakt</th>
                <th scope="col" className="px-4 py-2.5">Tjänster</th>
                <th scope="col" className="px-4 py-2.5"><span className="sr-only">Åtgärder</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visible.map((c) => (
                <tr key={c.id} className="align-top">
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{c.full_name}</div>
                    {c.experience_summary && <div className="mt-0.5 line-clamp-2 max-w-sm text-xs text-slate-500">{c.experience_summary}</div>}
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {c.email && <div>{c.email}</div>}
                    {c.linkedin_url && (
                      <a href={c.linkedin_url} target="_blank" rel="noopener noreferrer" className="text-blue-700 hover:underline">
                        LinkedIn<span className="sr-only"> (öppnas i ny flik)</span>
                      </a>
                    )}
                    {!c.email && !c.linkedin_url && <span className="text-slate-400">–</span>}
                  </td>
                  <td className="px-4 py-3">
                    <ul className="flex flex-col gap-1">
                      {c.applications.map((a) => (
                        <li key={a.id} className="flex flex-wrap items-center gap-1.5">
                          <Link to={`/?jobb=${a.job_id}&namn=${encodeURIComponent(c.full_name)}`} className="text-slate-800 hover:underline">
                            {a.job.title}
                          </Link>
                          <Badge tone="blue">{STAGE_LABELS[a.stage]}</Badge>
                          {a.job.status === 'archived' && <Badge>Arkiverad</Badge>}
                        </li>
                      ))}
                    </ul>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap justify-end gap-1.5">
                      <Button size="sm" onClick={() => setDialog({ kind: 'edit', candidate: c })}>Redigera</Button>
                      <Button size="sm" onClick={() => setDialog({ kind: 'link', candidate: c })}>Koppla till tjänst</Button>
                      <Button size="sm" variant="danger" onClick={() => setDialog({ kind: 'delete', candidate: c })}>Ta bort</Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Dialog
        open={dialog?.kind === 'new' || dialog?.kind === 'edit'}
        onClose={() => setDialog(null)}
        title={dialog?.kind === 'edit' ? 'Redigera kandidat' : 'Ny kandidat'}
        wide
      >
        {dialog?.kind === 'new' && openJobs.length === 0 ? (
          <EmptyState title="Det finns ingen öppen tjänst">
            <Link to="/jobb" className="text-blue-700 underline">Skapa en tjänst först</Link>
          </EmptyState>
        ) : dialog?.kind === 'new' || dialog?.kind === 'edit' ? (
          <CandidateForm
            candidate={dialog.kind === 'edit' ? dialog.candidate : null}
            openJobs={openJobs}
            onDone={() => setDialog(null)}
          />
        ) : null}
      </Dialog>

      <Dialog open={dialog?.kind === 'link'} onClose={() => setDialog(null)} title="Koppla till tjänst">
        {dialog?.kind === 'link' && (
          <LinkJobForm
            candidate={dialog.candidate}
            jobs={openJobs.filter((j) => !dialog.candidate.applications.some((a) => a.job_id === j.id))}
            onDone={() => setDialog(null)}
          />
        )}
      </Dialog>

      <Dialog open={dialog?.kind === 'delete'} onClose={() => setDialog(null)} title="Ta bort kandidat">
        {dialog?.kind === 'delete' && <DeleteCandidate candidate={dialog.candidate} onDone={() => setDialog(null)} />}
      </Dialog>
    </section>
  )
}

function LinkJobForm({
  candidate,
  jobs,
  onDone,
}: {
  candidate: CandidateWithApplications
  jobs: { id: string; title: string }[]
  onDone: () => void
}) {
  const add = useAddApplication()
  const toast = useToast()
  const [jobId, setJobId] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [fieldError, setFieldError] = useState<string | undefined>()

  if (jobs.length === 0) {
    return <EmptyState title="Inga fler öppna tjänster">{candidate.full_name} är redan kopplad till alla öppna tjänster.</EmptyState>
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (add.isPending) return
    if (!jobId) {
      setFieldError('Välj en tjänst.')
      return
    }
    setFieldError(undefined)
    setError(null)
    try {
      await add.mutateAsync({ candidateId: candidate.id, jobId })
      toast(`${candidate.full_name} kopplades till tjänsten.`)
      onDone()
    } catch (err) {
      setError(toAppError(err).message)
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <p className="text-sm text-slate-600">
        {candidate.full_name} får ett eget kort i kolumnen Ny för den valda tjänsten.
      </p>
      <FormError message={error} />
      <SelectField label="Tjänst" required value={jobId} error={fieldError} onChange={(e) => setJobId(e.target.value)}>
        <option value="">Välj tjänst…</option>
        {jobs.map((j) => (
          <option key={j.id} value={j.id}>{j.title}</option>
        ))}
      </SelectField>
      <div className="flex justify-end gap-2">
        <Button onClick={onDone}>Avbryt</Button>
        <Button type="submit" variant="primary" loading={add.isPending}>Koppla</Button>
      </div>
    </form>
  )
}

function DeleteCandidate({ candidate, onDone }: { candidate: CandidateWithApplications; onDone: () => void }) {
  const del = useDeleteCandidate()
  const toast = useToast()
  const [error, setError] = useState<string | null>(null)
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-slate-700">
        Vill du ta bort <strong>{candidate.full_name}</strong>? Kandidatens {candidate.applications.length} ansökningar, påminnelser
        och AI-analyser tas också bort. Det går inte att ångra.
      </p>
      <FormError message={error} />
      <div className="flex justify-end gap-2">
        <Button onClick={onDone}>Avbryt</Button>
        <Button
          variant="danger"
          loading={del.isPending}
          onClick={async () => {
            setError(null)
            try {
              await del.mutateAsync(candidate.id)
              toast('Kandidaten togs bort.')
              onDone()
            } catch (err) {
              setError(toAppError(err).message)
            }
          }}
        >
          Ta bort permanent
        </Button>
      </div>
    </div>
  )
}
