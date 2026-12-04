// End-to-end: the full user journey through the real UI and the real Supabase backend.
import { expect, test, type Page } from '@playwright/test'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { randomBytes, randomUUID } from 'node:crypto'

// The configuration is checked BEFORE any client is created, so `--list` and runs without
// .env.local work: the tests are then reported as skipped instead of crashing at import time.
const url = process.env.VITE_SUPABASE_URL?.trim() ?? ''
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? ''
const configured = url !== '' && serviceKey !== ''
test.skip(!configured, 'Supabase credentials missing (VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY in .env.local)')

let svcClient: SupabaseClient | null = null
function svc(): SupabaseClient {
  svcClient ??= createClient(url, serviceKey, { auth: { persistSession: false } })
  return svcClient
}
const run = randomUUID().slice(0, 6)
const adminEmail = `e2e-${run}-admin@kandidatflow-test.example.com`
const adminPassword = randomBytes(15).toString('base64url')
const customerEmail = `e2e-${run}-kund@kandidatflow-test.example.com`
const orgName = `E2E Org ${run}`
const jobsErrorOrgName = `E2E Jobbfel ${run}`
const userIds: string[] = []

test.beforeAll(async () => {
  const { data, error } = await svc().auth.admin.createUser({
    email: adminEmail,
    password: adminPassword,
    email_confirm: true,
    app_metadata: { role: 'admin', organization_id: null, full_name: `E2E Admin ${run}` },
  })
  if (error) throw error
  userIds.push(data.user.id)
})

test.afterAll(async () => {
  const { data: p } = await svc().from('profiles').select('id').eq('email', customerEmail)
  for (const row of p ?? []) userIds.push(row.id)
  for (const id of userIds) await svc().auth.admin.deleteUser(id)
  await svc().from('organizations').delete().in('name', [orgName, jobsErrorOrgName])
})

async function login(page: Page, email: string, password: string) {
  await page.goto('/login')
  await page.getByLabel('E-post').fill(email)
  await page.getByLabel('Lösenord').fill(password)
  await page.getByRole('button', { name: 'Logga in' }).click()
}

function column(page: Page, stage: string) {
  return page.getByTestId(`column-${stage}`)
}

test('admin onboards a customer who runs a recruitment', async ({ page }) => {
  // Unauthenticated deep link redirects to login
  await page.goto('/kandidater')
  await expect(page).toHaveURL(/\/login\?next=%2Fkandidater/)

  // Wrong password gives a clear message
  await login(page, adminEmail, 'wrong-password-123')
  await expect(page.getByRole('alert')).toContainText('Fel e-postadress eller lösenord')

  // 1. Admin creates an organization and a customer account
  await login(page, adminEmail, adminPassword)
  await expect(page.getByRole('heading', { name: 'Administration' })).toBeVisible()
  await page.getByRole('button', { name: '+ Ny organisation' }).click()
  await page.getByRole('dialog').getByLabel('Namn').fill(orgName)
  await page.getByRole('dialog').getByRole('button', { name: 'Skapa' }).click()
  await expect(page.getByRole('heading', { name: orgName })).toBeVisible()

  await page.getByRole('button', { name: '+ Nytt konto' }).click()
  const dlg = page.getByRole('dialog')
  await dlg.getByRole('combobox', { name: 'Organisation' }).selectOption({ label: orgName })
  await dlg.getByLabel('Namn').fill('Kim Kund')
  await dlg.getByLabel('E-post').fill(customerEmail)
  const customerPassword = await dlg.getByLabel('Startlösenord').inputValue()
  expect(customerPassword.length).toBeGreaterThanOrEqual(10)
  // 5 (demo safety): passwords are masked by default so they don't end up in recordings.
  await expect(dlg.getByLabel('Startlösenord')).toHaveAttribute('type', 'password')
  await dlg.getByRole('button', { name: 'Skapa konto' }).click()
  const createdDialog = page.getByRole('dialog', { name: 'Kontot skapades' })
  await expect(createdDialog).toContainText(customerEmail)
  await expect(createdDialog).not.toContainText(customerPassword)
  await createdDialog.getByRole('button', { name: 'Visa' }).click()
  await expect(createdDialog.getByTestId('secret-value')).toHaveText(customerPassword)
  await page.getByRole('button', { name: 'Klar' }).click()

  // 10. Admin works inside the organization; the name is always shown
  await page
    .getByRole('listitem')
    .filter({ has: page.getByRole('heading', { name: orgName }) })
    .getByRole('button', { name: 'Arbeta i organisationen' })
    .click()
  await expect(page.getByTestId('active-org-name')).toHaveText(orgName)
  await page.getByRole('button', { name: 'Logga ut' }).click()

  // 2. Customer logs in
  await login(page, customerEmail, customerPassword)
  await expect(page.getByRole('heading', { name: 'Rekryteringstavla' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Administration' })).toHaveCount(0)

  // 4. Create two jobs
  for (const title of ['Frontendutvecklare', 'Backendutvecklare']) {
    await page.getByRole('link', { name: 'Tjänster' }).click()
    await page.getByRole('button', { name: '+ Ny tjänst' }).click()
    await page.getByRole('dialog').getByLabel('Titel').fill(title)
    await page.getByRole('dialog').getByLabel('Krav').fill('React\nTypeScript')
    await page.getByRole('dialog').getByRole('button', { name: 'Skapa tjänst' }).click()
    await expect(page.getByRole('heading', { name: title })).toBeVisible()
  }

  // 5–6. Add candidates; validation errors are shown next to fields and input is kept
  await page.getByRole('link', { name: 'Tavla' }).click()
  await page.getByRole('button', { name: '+ Ny kandidat' }).click()
  let form = page.getByRole('dialog')
  await form.getByLabel('Namn').fill('   ')
  await form.getByLabel('LinkedIn').fill('http://evil.example.com')
  await form.getByRole('button', { name: 'Lägg till kandidat' }).click()
  await expect(form.getByText('Välj vilken tjänst kandidaten söker.')).toBeVisible()
  await expect(form.getByText(/LinkedIn-länk/)).toBeVisible()
  await expect(form.getByLabel('LinkedIn')).toHaveValue('http://evil.example.com')
  await form.getByLabel('Tjänst').selectOption({ label: 'Frontendutvecklare' })
  await form.getByLabel('Namn').fill('Alva Exempel')
  await form.getByLabel('LinkedIn').fill('https://www.linkedin.com/in/alva-exempel')
  await form.getByRole('button', { name: 'Lägg till kandidat' }).click()
  await expect(column(page, 'ny').getByRole('button', { name: 'Alva Exempel', exact: true })).toBeVisible()

  await page.getByRole('button', { name: '+ Ny kandidat' }).click()
  form = page.getByRole('dialog')
  await form.getByLabel('Tjänst').selectOption({ label: 'Backendutvecklare' })
  await form.getByLabel('Namn').fill('Bo Bengtsson')
  await form.getByRole('button', { name: 'Lägg till kandidat' }).click()
  await expect(column(page, 'ny').getByRole('button', { name: 'Bo Bengtsson', exact: true })).toBeVisible()

  // 7. Change stage with the accessible control; persists after reload
  const saved = page.waitForResponse(
    (r) => r.url().includes('/rest/v1/applications') && r.request().method() === 'PATCH',
  )
  await page.getByLabel('Etapp för Alva Exempel').selectOption('intervju')
  await expect(column(page, 'intervju').getByRole('button', { name: 'Alva Exempel', exact: true })).toBeVisible()
  expect((await saved).ok()).toBe(true)
  await page.reload()
  await expect(column(page, 'intervju').getByRole('button', { name: 'Alva Exempel', exact: true })).toBeVisible()

  // 9. Same candidate on another job, independent stage
  await page.getByRole('link', { name: 'Kandidater' }).click()
  await page.getByRole('row').filter({ hasText: 'Alva Exempel' }).getByRole('button', { name: 'Koppla till tjänst' }).click()
  await page.getByRole('dialog').getByLabel('Tjänst').selectOption({ label: 'Backendutvecklare' })
  await page.getByRole('dialog').getByRole('button', { name: 'Koppla' }).click()
  await page.getByRole('link', { name: 'Tavla' }).click()
  await expect(column(page, 'intervju').getByRole('button', { name: 'Alva Exempel', exact: true })).toHaveCount(1)
  await expect(column(page, 'ny').getByRole('button', { name: 'Alva Exempel', exact: true })).toHaveCount(1)

  // 8. Job + name filters together, case-insensitive, stored in URL
  await page.getByLabel('Tjänst').selectOption({ label: 'Backendutvecklare' })
  await page.getByLabel('Kandidatnamn').fill('alva')
  await expect(page.getByTestId('candidate-card')).toHaveCount(1)
  await expect(column(page, 'ny').getByRole('button', { name: 'Alva Exempel', exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByTestId('candidate-card')).toHaveCount(1)
  await page.getByLabel('Kandidatnamn').fill('zzz')
  await expect(page.getByText('Inga kandidater matchar filtren')).toBeVisible()
  await page.getByRole('button', { name: 'Rensa filter' }).first().click()
  await expect(page.getByTestId('candidate-card')).toHaveCount(3)

  // 17. Next step: overdue reminder is highlighted and filterable
  await column(page, 'ny').getByRole('button', { name: 'Bo Bengtsson' }).click()
  const detail = page.getByRole('dialog')
  await detail.getByLabel('Åtgärd').fill('Kontakta kandidaten')
  await detail.getByLabel('Datum').fill('2020-01-15')
  await detail.getByRole('button', { name: 'Spara nästa steg' }).click()
  await expect(detail.getByTestId('next-step').first()).toHaveAttribute('data-state', 'overdue')

  // 18. AI panel reports its real state
  await expect(detail.getByText(/AI-stöd/)).toBeVisible()
  await detail.getByRole('button', { name: 'Stäng' }).click()

  await page.getByRole('button', { name: 'Försenade' }).click()
  await expect(page.getByTestId('candidate-card')).toHaveCount(1)
  await expect(page.getByTestId('candidate-card').getByText('Försenad')).toBeVisible()
  await page.getByRole('button', { name: 'Idag' }).click()
  await expect(page.getByTestId('candidate-card')).toHaveCount(0)

  // Logout clears data and protects routes
  await page.getByRole('button', { name: 'Logga ut' }).click()
  await expect(page).toHaveURL(/\/login/)
  await page.goto('/')
  await expect(page).toHaveURL(/\/login/)
})

test('16: backend outage shows a clear message (mobile viewport)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await login(page, adminEmail, adminPassword)
  await expect(page.getByRole('heading', { name: 'Administration' })).toBeVisible()
  await page.route('**/rest/v1/**', (route) => route.abort('internetdisconnected'))
  await page.reload()
  await expect(page.getByRole('alert').first()).toBeVisible()
  await page.unroute('**/rest/v1/**')
})

test('jobs failing to load shows an error with retry, not an empty board', async ({ page }) => {
  const { data: org, error } = await svc().from('organizations').insert({ name: jobsErrorOrgName }).select('id').single()
  if (error) throw error
  await svc().from('jobs').insert({ organization_id: org.id, title: 'Testtjänst' })

  await login(page, adminEmail, adminPassword)
  await page
    .getByRole('listitem')
    .filter({ has: page.getByRole('heading', { name: jobsErrorOrgName }) })
    .getByRole('button', { name: 'Arbeta i organisationen' })
    .click()
  await expect(page.getByRole('heading', { name: 'Rekryteringstavla' })).toBeVisible()

  // Only the jobs request fails; the board request still works.
  await page.route(/\/rest\/v1\/jobs\?/, (route) => route.abort('internetdisconnected'))
  await page.reload()
  const jobsError = page.getByTestId('jobs-load-error')
  await expect(jobsError).toBeVisible()
  await expect(jobsError).toContainText('Tjänsterna kunde inte hämtas')
  await expect(page.getByText('Tavlan är tom')).toHaveCount(0)

  await page.unroute(/\/rest\/v1\/jobs\?/)
  await jobsError.getByRole('button', { name: 'Försök igen' }).click()
  await expect(jobsError).toHaveCount(0)
  await expect(page.getByRole('combobox', { name: 'Tjänst (valfritt)' })).toContainText('Testtjänst')
})

test('the interface can be switched between Swedish and English', async ({ page }) => {
  await page.goto('/login')
  await page.getByRole('button', { name: 'English' }).click()
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible()
  await page.getByLabel('E-mail').fill(adminEmail)
  await page.getByLabel('Password').fill(adminPassword)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('heading', { name: 'Administration' })).toBeVisible()
  await expect(page.getByRole('button', { name: '+ New account' })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')

  // The choice survives a reload, and switching back restores Swedish.
  await page.reload()
  await expect(page.getByRole('button', { name: '+ New account' })).toBeVisible()
  await page.getByRole('button', { name: 'Svenska' }).click()
  await expect(page.getByRole('button', { name: '+ Nytt konto' })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'sv')
})
