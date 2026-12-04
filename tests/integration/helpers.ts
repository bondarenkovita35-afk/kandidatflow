import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { randomBytes, randomUUID } from 'node:crypto'

export const url = process.env.VITE_SUPABASE_URL ?? ''
export const anonKey = process.env.VITE_SUPABASE_ANON_KEY ?? ''
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? ''

export const integrationConfigured = Boolean(url && anonKey && serviceKey)

const opts = { auth: { persistSession: false, autoRefreshToken: false } }

/** Service client is ONLY used for setup, cleanup and verifying state – never for the checks themselves. */
export const service = (): SupabaseClient => createClient(url, serviceKey, opts)
export const anon = (): SupabaseClient => createClient(url, anonKey, opts)

export const runId = randomUUID().slice(0, 8)
export const password = () => randomBytes(18).toString('base64url')

export interface TestUser {
  id: string
  email: string
  password: string
  client: SupabaseClient
  accessToken: string
}

export async function createTestUser(
  svc: SupabaseClient,
  role: 'admin' | 'customer',
  organizationId: string | null,
  label: string,
): Promise<TestUser> {
  const email = `it-${runId}-${label}@kandidatflow-test.example.com`
  const pw = password()
  const { data, error } = await svc.auth.admin.createUser({
    email,
    password: pw,
    email_confirm: true,
    app_metadata: { role, organization_id: organizationId, full_name: `Test ${label}` },
  })
  if (error || !data.user) throw new Error(`createUser failed: ${error?.message}`)
  return signIn(email, pw, data.user.id)
}

export async function signIn(email: string, pw: string, id?: string): Promise<TestUser> {
  const client = anon()
  const { data, error } = await client.auth.signInWithPassword({ email, password: pw })
  if (error || !data.session) throw new Error(`signIn failed for ${email}: ${error?.message}`)
  return { id: id ?? data.user.id, email, password: pw, client, accessToken: data.session.access_token }
}

export async function callFunction(name: string, body: unknown, accessToken?: string) {
  const res = await fetch(`${url}/functions/v1/${name}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: anonKey,
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: JSON.stringify(body),
  })
  let json: unknown = null
  try {
    json = await res.json()
  } catch {
    // ignore
  }
  return { status: res.status, json: json as { error?: { code?: string }; [k: string]: unknown } | null }
}
