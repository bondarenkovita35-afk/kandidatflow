import { createClient, type SupabaseClient } from '@supabase/supabase-js'

export function requireEnv(name: string): string {
  const value = process.env[name]?.trim()
  if (!value) {
    console.error(`Missing environment variable ${name}. See .env.example.`)
    process.exit(1)
  }
  return value
}

export function serviceClient(): SupabaseClient {
  return createClient(requireEnv('VITE_SUPABASE_URL'), requireEnv('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}
