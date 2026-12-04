import { useMemo, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useCreateOrganization, useCreateUser, useOrganizations, useProfiles } from '../api/hooks'
import { useOrg } from '../auth/OrgProvider'
import { useToast } from '../components/Toast'
import { Badge, Button, Dialog, EmptyState, ErrorState, FormError, PageLoader, PasswordField, SelectField, TextField } from '../components/ui'
import { t } from '../i18n/i18n'
import { toAppError } from '../lib/errors'
import type { Organization, Profile } from '../lib/types'
import { fieldErrors, generatePassword, newUserSchema, organizationSchema, type FieldErrors } from '../lib/validation'

export function AdminPage() {
  const orgs = useOrganizations()
  const profiles = useProfiles()
  const { orgId, selectOrg } = useOrg()
  const navigate = useNavigate()
  const [dialog, setDialog] = useState<'org' | 'user' | null>(null)
  const [created, setCreated] = useState<{ user: Profile; password: string } | null>(null)

  const usersByOrg = useMemo(() => {
    const map = new Map<string | null, Profile[]>()
    for (const p of profiles.data ?? []) {
      const list = map.get(p.organization_id) ?? []
      list.push(p)
      map.set(p.organization_id, list)
    }
    return map
  }, [profiles.data])

  function workIn(org: Organization) {
    selectOrg(org.id)
    navigate('/')
  }

  return (
    <section aria-labelledby="admin-title" className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 id="admin-title" className="text-xl font-semibold text-slate-900">
          {t('Administration')}
        </h1>
        <div className="ml-auto flex gap-2">
          <Button onClick={() => setDialog('org')}>{t('+ Ny organisation')}</Button>
          <Button variant="primary" onClick={() => setDialog('user')}>
            {t('+ Nytt konto')}
          </Button>
        </div>
      </div>
      {!orgId && (
        <p className="rounded-md border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm text-blue-900">
          {t('Välj ”Arbeta i organisationen” för att hantera tjänster, kandidater och tavla åt en kund.')}
        </p>
      )}

      <section aria-labelledby="orgs-h">
        <h2 id="orgs-h" className="mb-2 text-base font-semibold text-slate-800">
          {t('Kundorganisationer')}
        </h2>
        {orgs.isPending ? (
          <PageLoader />
        ) : orgs.isError ? (
          <ErrorState message={toAppError(orgs.error).message} onRetry={() => void orgs.refetch()} />
        ) : orgs.data.length === 0 ? (
          <EmptyState title={t('Inga organisationer ännu')}>{t('Skapa den första kundorganisationen.')}</EmptyState>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {orgs.data.map((org) => {
              const users = usersByOrg.get(org.id) ?? []
              return (
                <li key={org.id} className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
                  <div className="flex items-center gap-2">
                    <h3 className="font-semibold text-slate-900">{org.name}</h3>
                    {orgId === org.id && <Badge tone="amber">{t('Aktiv')}</Badge>}
                  </div>
                  <ul className="text-sm text-slate-600">
                    {users.length === 0 ? (
                      <li className="italic text-slate-400">{t('Inga användare')}</li>
                    ) : (
                      users.map((u) => (
                        <li key={u.id}>
                          {u.full_name} <span className="text-slate-400">· {u.email}</span>
                        </li>
                      ))
                    )}
                  </ul>
                  <Button size="sm" variant="primary" className="mt-auto self-start" onClick={() => workIn(org)}>
                    {t('Arbeta i organisationen')}
                  </Button>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="admins-h">
        <h2 id="admins-h" className="mb-2 text-base font-semibold text-slate-800">
          {t('Administratörer')}
        </h2>
        {profiles.isError ? (
          <ErrorState message={toAppError(profiles.error).message} onRetry={() => void profiles.refetch()} />
        ) : (
          <ul className="rounded-lg border border-slate-200 bg-white text-sm">
            {(usersByOrg.get(null) ?? []).map((u) => (
              <li key={u.id} className="border-b border-slate-100 px-4 py-2 last:border-0">
                {u.full_name} <span className="text-slate-400">· {u.email}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Dialog open={dialog === 'org'} onClose={() => setDialog(null)} title={t('Ny organisation')}>
        {dialog === 'org' && <OrgForm onDone={() => setDialog(null)} />}
      </Dialog>
      <Dialog open={dialog === 'user'} onClose={() => setDialog(null)} title={t('Nytt konto')}>
        {dialog === 'user' && (
          <UserForm
            orgs={orgs.data ?? []}
            onDone={(result) => {
              setDialog(null)
              if (result) setCreated(result)
            }}
          />
        )}
      </Dialog>
      <Dialog open={created !== null} onClose={() => setCreated(null)} title={t('Kontot skapades')}>
        {created && (
          <div className="flex flex-col gap-3 text-sm">
            <p>
              {t('Kontot för {name} ({role}) är skapat.', {
                name: created.user.full_name,
                role: created.user.role === 'admin' ? t('administratör') : t('kund'),
              })}
            </p>
            <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-amber-950">
              {t('Lösenordet visas bara nu och sparas inte i KandidatFlow. Lämna det till användaren på ett säkert sätt.')}
            </p>
            <dl className="grid grid-cols-[100px_1fr] items-center gap-y-1">
              <dt className="text-slate-500">{t('E-post')}</dt>
              <dd className="font-mono">{created.user.email}</dd>
              <dt className="text-slate-500">{t('Lösenord')}</dt>
              <dd>
                <SecretValue value={created.password} />
              </dd>
            </dl>
            <div className="flex justify-end gap-2">
              <Button onClick={() => void navigator.clipboard?.writeText(created.password)}>{t('Kopiera lösenord')}</Button>
              <Button variant="primary" onClick={() => setCreated(null)}>
                {t('Klar')}
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </section>
  )
}

function OrgForm({ onDone }: { onDone: () => void }) {
  const create = useCreateOrganization()
  const toast = useToast()
  const [name, setName] = useState('')
  const [errors, setErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<string | null>(null)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (create.isPending) return
    const parsed = organizationSchema.safeParse({ name })
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error))
      return
    }
    setErrors({})
    setFormError(null)
    try {
      await create.mutateAsync(parsed.data.name)
      toast(t('Organisationen skapades.'))
      onDone()
    } catch (err) {
      setFormError(toAppError(err).message)
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <FormError message={formError} />
      <TextField label={t('Namn')} required maxLength={120} value={name} error={errors.name} onChange={(e) => setName(e.target.value)} />
      <div className="flex justify-end gap-2">
        <Button onClick={onDone}>{t('Avbryt')}</Button>
        <Button type="submit" variant="primary" loading={create.isPending}>
          {t('Skapa')}
        </Button>
      </div>
    </form>
  )
}

function UserForm({
  orgs,
  onDone,
}: {
  orgs: Organization[]
  onDone: (result: { user: Profile; password: string } | null) => void
}) {
  const create = useCreateUser()
  const [values, setValues] = useState({
    full_name: '',
    email: '',
    password: generatePassword(),
    role: 'customer' as 'admin' | 'customer',
    organization_id: '',
  })
  const [errors, setErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<string | null>(null)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (create.isPending) return
    const parsed = newUserSchema.safeParse(values)
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error))
      return
    }
    setErrors({})
    setFormError(null)
    try {
      const user = await create.mutateAsync(parsed.data)
      onDone({ user, password: parsed.data.password })
    } catch (err) {
      const appErr = toAppError(err)
      setFormError(appErr.message)
      if (appErr.fields) setErrors(appErr.fields)
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <FormError message={formError} />
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 text-sm font-medium text-slate-800">{t('Roll')}</legend>
        {(
          [
            ['customer', t('Kund – arbetar i en organisation')],
            ['admin', t('Administratör – hanterar hela plattformen')],
          ] as const
        ).map(([role, label]) => (
          <label key={role} className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="role"
              value={role}
              checked={values.role === role}
              onChange={() => setValues({ ...values, role })}
            />
            {label}
          </label>
        ))}
      </fieldset>
      {values.role === 'customer' && (
        <SelectField
          label={t('Organisation')}
          required
          value={values.organization_id}
          error={errors.organization_id}
          onChange={(e) => setValues({ ...values, organization_id: e.target.value })}
        >
          <option value="">{t('Välj organisation…')}</option>
          {orgs.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </SelectField>
      )}
      <TextField
        label={t('Namn')}
        required
        maxLength={120}
        value={values.full_name}
        error={errors.full_name}
        onChange={(e) => setValues({ ...values, full_name: e.target.value })}
      />
      <TextField
        label={t('E-post')}
        type="email"
        required
        autoComplete="off"
        maxLength={254}
        value={values.email}
        error={errors.email}
        onChange={(e) => setValues({ ...values, email: e.target.value })}
      />
      <div className="flex items-end gap-2">
        <div className="flex-1">
          <PasswordField
            label={t('Startlösenord')}
            required
            autoComplete="new-password"
            hint={t('Minst 10 tecken. Dolt som standard – visas en gång efter att kontot skapats.')}
            value={values.password}
            error={errors.password}
            onChange={(e) => setValues({ ...values, password: e.target.value })}
          />
        </div>
        <Button className="mb-5" onClick={() => setValues({ ...values, password: generatePassword() })}>
          {t('Generera')}
        </Button>
      </div>
      <div className="flex justify-end gap-2">
        <Button onClick={() => onDone(null)}>{t('Avbryt')}</Button>
        <Button type="submit" variant="primary" loading={create.isPending}>
          {t('Skapa konto')}
        </Button>
      </div>
    </form>
  )
}

/** Shows a secret masked by default so it doesn't end up in screenshots or screen recordings. */
function SecretValue({ value }: { value: string }) {
  const [visible, setVisible] = useState(false)
  return (
    <span className="flex items-center gap-2">
      <span className="font-mono break-all" data-testid="secret-value">
        {visible ? value : '•'.repeat(Math.min(value.length, 16))}
      </span>
      <Button size="sm" aria-pressed={visible} onClick={() => setVisible((v) => !v)}>
        {visible ? t('Dölj') : t('Visa')}
      </Button>
    </span>
  )
}
