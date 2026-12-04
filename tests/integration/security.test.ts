// Integration tests against a REAL Supabase project. Access checks are performed
// with real user sessions (anon key + user JWT), never with the service role.
// The service role is only used for setup, cleanup and for verifying that a
// forbidden write really left the data unchanged.
import type { SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { anon, callFunction, createTestUser, integrationConfigured, runId, service, signIn, type TestUser } from './helpers'

const d = integrationConfigured ? describe : describe.skip

d('tenant isolation and access control', () => {
  let svc: SupabaseClient
  let orgA: string
  let orgB: string
  let a: TestUser
  let a2: TestUser
  let b: TestUser
  let admin: TestUser
  let jobA: string
  let jobA2: string
  let jobB: string
  let candA: string
  let candB: string
  let appB: string
  const createdUserIds: string[] = []
  const createdOrgIds: string[] = []

  beforeAll(async () => {
    svc = service()
    const { data: orgs, error } = await svc
      .from('organizations')
      .insert([{ name: `IT Org A ${runId}` }, { name: `IT Org B ${runId}` }])
      .select('id, name')
    if (error || !orgs) throw error
    orgA = orgs.find((o) => o.name.startsWith('IT Org A'))!.id
    orgB = orgs.find((o) => o.name.startsWith('IT Org B'))!.id
    createdOrgIds.push(orgA, orgB)

    a = await createTestUser(svc, 'customer', orgA, 'a')
    a2 = await createTestUser(svc, 'customer', orgA, 'a2')
    b = await createTestUser(svc, 'customer', orgB, 'b')
    admin = await createTestUser(svc, 'admin', null, 'admin')
    createdUserIds.push(a.id, a2.id, b.id, admin.id)

    // Customer B creates its own data with its own session.
    const jb = await b.client.from('jobs').insert({ organization_id: orgB, title: 'B secret job', requirements: 'X' }).select('id').single()
    expect(jb.error).toBeNull()
    jobB = jb.data!.id
    const cb = await b.client.rpc('create_candidate_with_application', {
      p_organization_id: orgB,
      p_job_id: jobB,
      p_full_name: 'B Candidate',
      p_email: '',
      p_linkedin_url: '',
      p_experience_summary: '',
      p_cv_text: 'Erfaren utvecklare med lång erfarenhet av X och Y, har arbetat i många projekt.',
    })
    expect(cb.error).toBeNull()
    candB = cb.data as string
    const ab = await svc.from('applications').select('id').eq('candidate_id', candB).single()
    appB = ab.data!.id
  })

  afterAll(async () => {
    if (!svc) return
    for (const id of createdUserIds) await svc.auth.admin.deleteUser(id)
    if (createdOrgIds.length) await svc.from('organizations').delete().in('id', createdOrgIds)
  })

  it('4–6: customer creates a job and a candidate; the card starts in "ny"', async () => {
    const j = await a.client.from('jobs').insert({ organization_id: orgA, title: 'A job', requirements: 'React' }).select('id, status').single()
    expect(j.error).toBeNull()
    expect(j.data!.status).toBe('open')
    jobA = j.data!.id
    const j2 = await a.client.from('jobs').insert({ organization_id: orgA, title: 'A job 2' }).select('id').single()
    jobA2 = j2.data!.id

    const c = await a.client.rpc('create_candidate_with_application', {
      p_organization_id: orgA,
      p_job_id: jobA,
      p_full_name: 'Anna Andersson',
      p_email: 'anna@example.com',
      p_linkedin_url: 'https://www.linkedin.com/in/anna',
      p_experience_summary: 'Frontend',
      p_cv_text: '',
    })
    expect(c.error).toBeNull()
    candA = c.data as string
    const apps = await a.client.from('applications').select('stage, job_id').eq('candidate_id', candA)
    expect(apps.data).toEqual([{ stage: 'ny', job_id: jobA }])
  })

  it('7: stage change persists', async () => {
    const upd = await a.client.from('applications').update({ stage: 'intervju' }).eq('candidate_id', candA).eq('job_id', jobA).select('stage').single()
    expect(upd.error).toBeNull()
    const fresh = await a2.client.from('applications').select('stage').eq('candidate_id', candA).eq('job_id', jobA).single()
    expect(fresh.data!.stage).toBe('intervju')
  })

  it('9: one candidate can be on different stages for two jobs; duplicates are rejected', async () => {
    const add = await a.client.from('applications').insert({ organization_id: orgA, candidate_id: candA, job_id: jobA2 }).select('stage').single()
    expect(add.error).toBeNull()
    expect(add.data!.stage).toBe('ny')
    const dup = await a.client.from('applications').insert({ organization_id: orgA, candidate_id: candA, job_id: jobA2 })
    expect(dup.error?.code).toBe('23505')
    const stages = await a.client.from('applications').select('job_id, stage').eq('candidate_id', candA)
    expect(new Set(stages.data!.map((s: { stage: string }) => s.stage))).toEqual(new Set(['intervju', 'ny']))
  })

  it('invalid stage values are rejected by the database', async () => {
    const r = await a.client.from('applications').update({ stage: 'hired' }).eq('candidate_id', candA).eq('job_id', jobA)
    expect(r.error?.code).toBe('23514')
  })

  it('11: customer A cannot read any data of customer B', async () => {
    for (const table of ['jobs', 'candidates', 'applications', 'cv_analyses'] as const) {
      const all = await a.client.from(table).select('organization_id')
      expect(all.error).toBeNull()
      expect(all.data!.every((r: { organization_id: string }) => r.organization_id === orgA)).toBe(true)
    }
    const direct = await a.client.from('jobs').select('id').eq('id', jobB)
    expect(direct.data).toEqual([])
    const orgs = await a.client.from('organizations').select('id')
    expect(orgs.data!.map((o: { id: string }) => o.id)).toEqual([orgA])
    const profiles = await a.client.from('profiles').select('id, organization_id')
    expect(profiles.data!.every((p: { organization_id: string }) => p.organization_id === orgA)).toBe(true)
  })

  it('12: customer A cannot modify or delete B data by direct request (data verified unchanged)', async () => {
    const upd = await a.client.from('jobs').update({ title: 'hacked' }).eq('id', jobB).select('id')
    expect(upd.data ?? []).toEqual([])
    const updApp = await a.client.from('applications').update({ stage: 'avslagen' }).eq('id', appB).select('id')
    expect(updApp.data ?? []).toEqual([])
    const del = await a.client.from('candidates').delete().eq('id', candB).select('id')
    expect(del.data ?? []).toEqual([])

    const job = await svc.from('jobs').select('title').eq('id', jobB).single()
    expect(job.data!.title).toBe('B secret job')
    const app = await svc.from('applications').select('stage').eq('id', appB).single()
    expect(app.data!.stage).toBe('ny')
    const cand = await svc.from('candidates').select('id').eq('id', candB)
    expect(cand.data).toHaveLength(1)
  })

  it('12b: customer A cannot insert rows into organization B', async () => {
    const job = await a.client.from('jobs').insert({ organization_id: orgB, title: 'Injected' })
    expect(job.error?.code).toBe('42501')
    const rpc = await a.client.rpc('create_candidate_with_application', {
      p_organization_id: orgB,
      p_job_id: jobB,
      p_full_name: 'Injected',
      p_email: '',
      p_linkedin_url: '',
      p_experience_summary: '',
      p_cv_text: '',
    })
    expect(rpc.error).not.toBeNull()
    const injected = await svc.from('candidates').select('id').eq('full_name', 'Injected')
    expect(injected.data).toEqual([])
  })

  it('13: a candidate and a job from different organizations cannot be linked', async () => {
    // As customer A (RLS blocks it)
    const asCustomer = await a.client.from('applications').insert({ organization_id: orgA, candidate_id: candA, job_id: jobB })
    expect(asCustomer.error).not.toBeNull()
    // Even as admin, who passes RLS for both orgs, the composite foreign keys block it.
    const asAdmin1 = await admin.client.from('applications').insert({ organization_id: orgA, candidate_id: candA, job_id: jobB })
    expect(asAdmin1.error?.code).toBe('23503')
    const asAdmin2 = await admin.client.from('applications').insert({ organization_id: orgB, candidate_id: candA, job_id: jobB })
    expect(asAdmin2.error?.code).toBe('23503')
    const links = await svc.from('applications').select('id').eq('candidate_id', candA).eq('job_id', jobB)
    expect(links.data).toEqual([])
  })

  it('organization_id and links are immutable for clients', async () => {
    const move = await a.client.from('jobs').update({ organization_id: orgB }).eq('id', jobA)
    expect(move.error).not.toBeNull()
    const relink = await a.client.from('applications').update({ job_id: jobA2 }).eq('candidate_id', candA).eq('job_id', jobA)
    expect(relink.error).not.toBeNull()
    const job = await svc.from('jobs').select('organization_id').eq('id', jobA).single()
    expect(job.data!.organization_id).toBe(orgA)
  })

  it('14: customer cannot escalate role, change organization or create profiles', async () => {
    const role = await a.client.from('profiles').update({ role: 'admin' }).eq('id', a.id)
    expect(role.error).not.toBeNull()
    const org = await a.client.from('profiles').update({ organization_id: orgB }).eq('id', a.id)
    expect(org.error).not.toBeNull()
    const ins = await a.client.from('profiles').insert({ id: a.id, role: 'admin', full_name: 'x', email: 'x@x.se' })
    expect(ins.error).not.toBeNull()
    // user_metadata is user-editable but is never used for authorization.
    await a.client.auth.updateUser({ data: { role: 'admin', organization_id: orgB } })
    const p = await svc.from('profiles').select('role, organization_id').eq('id', a.id).single()
    expect(p.data).toEqual({ role: 'customer', organization_id: orgA })
    const orgsAfter = await a.client.from('organizations').select('id')
    expect(orgsAfter.data!.map((o: { id: string }) => o.id)).toEqual([orgA])
    const newOrg = await a.client.from('organizations').insert({ name: `Evil ${runId}` })
    expect(newOrg.error?.code).toBe('42501')
  })

  it('14b: customer cannot call the admin account-creation function', async () => {
    const res = await callFunction(
      'admin-create-user',
      { email: `evil-${runId}@example.com`, password: 'longenough123', full_name: 'Evil', role: 'admin', organization_id: null },
      a.accessToken,
    )
    expect(res.status).toBe(403)
    const p = await svc.from('profiles').select('id').eq('email', `evil-${runId}@example.com`)
    expect(p.data).toEqual([])
  })

  it('15: unauthenticated requests get no application data', async () => {
    const client = anon()
    for (const table of ['organizations', 'profiles', 'jobs', 'candidates', 'applications', 'cv_analyses', 'ai_request_log'] as const) {
      const r = await client.from(table).select('*').limit(1)
      expect(r.data ?? []).toEqual([])
    }
    const rpc = await client.rpc('create_candidate_with_application', {
      p_organization_id: orgA,
      p_job_id: jobA,
      p_full_name: 'Anon',
      p_email: '',
      p_linkedin_url: '',
      p_experience_summary: '',
      p_cv_text: '',
    })
    expect(rpc.error).not.toBeNull()
    const fn = await callFunction('admin-create-user', { email: 'x@example.com' })
    expect(fn.status).toBe(401)
    const ai = await callFunction('ai-cv-analysis', { action: 'status' })
    expect(ai.status).toBe(401)
  })

  it('1–3, 10: admin creates an organization, a customer account and another admin', async () => {
    const org = await admin.client.from('organizations').insert({ name: `IT Org C ${runId}` }).select('id').single()
    expect(org.error).toBeNull()
    const orgC = org.data!.id
    createdOrgIds.push(orgC)

    const custEmail = `it-${runId}-c@kandidatflow-test.example.com`
    const custPw = 'Customer-pass-123'
    const res = await callFunction(
      'admin-create-user',
      { email: custEmail, password: custPw, full_name: 'Customer C', role: 'customer', organization_id: orgC },
      admin.accessToken,
    )
    expect(res.status).toBe(201)
    const created = (res.json as { user: { id: string; role: string; organization_id: string } }).user
    createdUserIds.push(created.id)
    expect(created.role).toBe('customer')
    expect(created.organization_id).toBe(orgC)

    // 2: the new customer can log in and sees only its own (empty) organization
    const c = await signIn(custEmail, custPw)
    const orgs = await c.client.from('organizations').select('id')
    expect(orgs.data!.map((o: { id: string }) => o.id)).toEqual([orgC])
    const jobs = await c.client.from('jobs').select('id')
    expect(jobs.data).toEqual([])
    // 10: admin acts inside the selected organization
    const j = await admin.client.from('jobs').insert({ organization_id: orgC, title: 'Created by admin' }).select('id').single()
    expect(j.error).toBeNull()
    const seen = await c.client.from('jobs').select('title')
    expect(seen.data).toEqual([{ title: 'Created by admin' }])

    // 3: another admin
    const adminEmail = `it-${runId}-admin2@kandidatflow-test.example.com`
    const res2 = await callFunction(
      'admin-create-user',
      { email: adminEmail, password: 'Admin-pass-1234', full_name: 'Admin Two', role: 'admin', organization_id: null },
      admin.accessToken,
    )
    expect(res2.status).toBe(201)
    createdUserIds.push((res2.json as { user: { id: string } }).user.id)

    // duplicate e-mail
    const dup = await callFunction(
      'admin-create-user',
      { email: custEmail, password: 'Another-pass-123', full_name: 'Dup', role: 'customer', organization_id: orgC },
      admin.accessToken,
    )
    expect(dup.status).toBe(409)
  })

  it('16: account creation validates input and leaves no partial accounts', async () => {
    const cases = [
      { email: 'not-an-email', password: 'longenough123', full_name: 'X Y', role: 'customer', organization_id: orgA },
      { email: `short-${runId}@example.com`, password: 'short', full_name: 'X Y', role: 'customer', organization_id: orgA },
      { email: `noorg-${runId}@example.com`, password: 'longenough123', full_name: 'X Y', role: 'customer', organization_id: null },
      { email: `adminorg-${runId}@example.com`, password: 'longenough123', full_name: 'X Y', role: 'admin', organization_id: orgA },
      { email: `badrole-${runId}@example.com`, password: 'longenough123', full_name: 'X Y', role: 'superuser', organization_id: null },
    ]
    for (const body of cases) {
      const r = await callFunction('admin-create-user', body, admin.accessToken)
      expect(r.status, JSON.stringify(body)).toBe(400)
    }
    const missingOrg = await callFunction(
      'admin-create-user',
      { email: `ghost-${runId}@example.com`, password: 'longenough123', full_name: 'Ghost', role: 'customer', organization_id: '00000000-0000-4000-8000-000000000000' },
      admin.accessToken,
    )
    expect(missingOrg.status).toBe(400)
    const ghosts = await svc.from('profiles').select('id').like('email', `%-${runId}@example.com`)
    expect(ghosts.data).toEqual([])
  })

  it('auth users without trusted app_metadata get no profile and no access (DB trigger)', async () => {
    const pw = 'longenough123-noprofile'
    const email = `noprofile-${runId}@kandidatflow-test.example.com`
    const { data, error } = await svc.auth.admin.createUser({ email, password: pw, email_confirm: true })
    if (data.user) createdUserIds.push(data.user.id)
    expect(error).toBeNull()
    const profile = await svc.from('profiles').select('id').eq('id', data.user!.id)
    expect(profile.data).toEqual([])

    // Even with a valid session, a user without a profile sees nothing and can write nothing.
    const ghost = await signIn(email, pw, data.user!.id)
    for (const table of ['organizations', 'jobs', 'candidates', 'applications', 'profiles']) {
      const res = await ghost.client.from(table).select('id')
      expect(res.data ?? []).toEqual([])
    }
    const insert = await ghost.client.from('jobs').insert({ organization_id: orgA, title: 'Ghost job' })
    expect(insert.error).not.toBeNull()
    const createViaFn = await callFunction(
      'admin-create-user',
      { email: `ghost2-${runId}@example.com`, password: 'longenough123', full_name: 'Ghost', role: 'admin' },
      ghost.accessToken,
    )
    expect(createViaFn.status).toBe(403)
  })

  it('customer accounts without an organization are rejected (DB trigger)', async () => {
    const { data, error } = await svc.auth.admin.createUser({
      email: `noorg-${runId}@kandidatflow-test.example.com`,
      password: 'longenough123',
      email_confirm: true,
      app_metadata: { role: 'customer', full_name: 'No Org' },
    })
    if (data.user) createdUserIds.push(data.user.id)
    expect(error).not.toBeNull()
    expect(data.user).toBeNull()
  })

  it('AI rate limit reservation is atomic under parallel requests and server-only', async () => {
    // Parallel requests for the same user: only one may pass the 10-second gap.
    const parallel = await Promise.all(
      Array.from({ length: 8 }, () =>
        svc.rpc('reserve_ai_request', { p_user_id: a2.id, p_max_per_hour: 20, p_min_seconds_between: 10 }),
      ),
    )
    expect(parallel.map((r) => r.error)).toEqual(Array(8).fill(null))
    expect(parallel.filter((r) => r.data === 'ok')).toHaveLength(1)
    expect(parallel.filter((r) => r.data === 'too_soon')).toHaveLength(7)

    // Hourly cap: parallel calls without a gap never exceed the limit.
    const capped = await Promise.all(
      Array.from({ length: 6 }, () =>
        svc.rpc('reserve_ai_request', { p_user_id: b.id, p_max_per_hour: 3, p_min_seconds_between: 0 }),
      ),
    )
    expect(capped.filter((r) => r.data === 'ok')).toHaveLength(3)
    expect(capped.filter((r) => r.data === 'hourly_limit')).toHaveLength(3)
    const logged = await svc.from('ai_request_log').select('id').eq('user_id', b.id)
    expect(logged.data).toHaveLength(3)

    // Clients cannot call it or read the log.
    const direct = await a.client.rpc('reserve_ai_request', { p_user_id: a.id, p_max_per_hour: 1000, p_min_seconds_between: 0 })
    expect(direct.error).not.toBeNull()
    const read = await a.client.from('ai_request_log').select('id')
    expect(read.data ?? []).toEqual([])
  })

  it('18: AI function enforces access and reports configuration honestly', async () => {
    const status = await callFunction('ai-cv-analysis', { action: 'status' }, a.accessToken)
    expect(status.status).toBe(200)
    expect(typeof (status.json as { configured: boolean }).configured).toBe('boolean')

    // A tries to analyze B's application: must not be found (RLS), regardless of AI config.
    const cross = await callFunction('ai-cv-analysis', { action: 'analyze', application_id: appB }, a.accessToken)
    if ((status.json as { configured: boolean }).configured) {
      expect(cross.status).toBe(404)
    } else {
      expect(cross.status).toBe(503)
      expect(cross.json?.error?.code).toBe('ai_not_configured')
    }
    const bad = await callFunction('ai-cv-analysis', { action: 'analyze', application_id: 'nope' }, a.accessToken)
    expect(bad.status).toBe(400)
    // Clients can never write analyses themselves.
    const ins = await a.client.from('cv_analyses').insert({ organization_id: orgA, application_id: appB, result: {}, model: 'x' })
    expect(ins.error).not.toBeNull()
  })
})
