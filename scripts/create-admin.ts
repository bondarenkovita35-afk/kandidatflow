// Bootstraps the FIRST platform admin. Runs locally with the service role key,
// so there is no public endpoint that can grant admin rights.
//
//   ADMIN_EMAIL=... ADMIN_PASSWORD=... ADMIN_FULL_NAME=... npm run create-admin
import { requireEnv, serviceClient } from './env.ts'

const email = requireEnv('ADMIN_EMAIL').toLowerCase()
const password = requireEnv('ADMIN_PASSWORD')
const fullName = requireEnv('ADMIN_FULL_NAME')

if (password.length < 10) {
  console.error('ADMIN_PASSWORD must be at least 10 characters.')
  process.exit(1)
}

const admin = serviceClient()

const { data, error } = await admin.auth.admin.createUser({
  email,
  password,
  email_confirm: true,
  // app_metadata is only writable with the service role; a DB trigger turns it into the profile.
  app_metadata: { role: 'admin', organization_id: null, full_name: fullName },
})

if (error || !data.user) {
  console.error(`Could not create admin: ${error?.message ?? 'unknown error'}`)
  process.exit(1)
}

const { data: profile } = await admin.from('profiles').select('role').eq('id', data.user.id).maybeSingle()
if (profile?.role !== 'admin') {
  await admin.auth.admin.deleteUser(data.user.id)
  console.error('Profile was not created correctly; the user was removed again.')
  process.exit(1)
}

console.log(`Admin created: ${email}`)
