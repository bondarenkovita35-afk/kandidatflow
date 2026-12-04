// Fills the database with FICTIONAL demo data: two independent customer
// organizations, their users, jobs, candidates and applications.
// Run explicitly with `npm run seed` (never automatically). `--reset` removes and
// recreates only the demo organizations and demo users created by this script.
import { requireEnv, serviceClient } from './env.ts'

const password = requireEnv('SEED_PASSWORD')
if (password.length < 10) {
  console.error('SEED_PASSWORD must be at least 10 characters.')
  process.exit(1)
}
const reset = process.argv.includes('--reset')
const db = serviceClient()

function stockholmDate(offsetDays: number): string {
  const d = new Date(Date.now() + offsetDays * 86_400_000)
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
}

type Stage = 'ny' | 'granskning' | 'intervju' | 'erbjudande' | 'anstalld' | 'avslagen'

interface SeedOrg {
  name: string
  users: { email: string; full_name: string }[]
  jobs: { key: string; title: string; description: string; requirements: string; status?: 'open' | 'archived' }[]
  candidates: {
    full_name: string
    email?: string
    linkedin_url?: string
    experience_summary: string
    cv_text: string
    applications: { job: string; stage: Stage; next_action?: string; due?: number; done?: boolean }[]
  }[]
}

const ORGS: SeedOrg[] = [
  {
    name: 'Nordljus Tech AB',
    users: [
      { email: 'rekryterare@nordljus.example.com', full_name: 'Maja Lind' },
      { email: 'chef@nordljus.example.com', full_name: 'Oskar Berg' },
    ],
    jobs: [
      {
        key: 'fe',
        title: 'Frontendutvecklare (React)',
        description: 'Vi bygger en plattform för energibolag och söker en frontendutvecklare till vårt produktteam i Göteborg. Hybrid, 2 dagar på kontoret.',
        requirements: 'Minst 3 års erfarenhet av React\nTypeScript\nTestning med Playwright eller Cypress\nErfarenhet av tillgänglighet (WCAG)\nSvenska och engelska i tal och skrift',
      },
      {
        key: 'be',
        title: 'Backendutvecklare (.NET)',
        description: 'Backendutvecklare som vill bygga API:er och integrationer i Azure.',
        requirements: 'C# och .NET 8 eller senare\nREST-API:er\nSQL Server eller PostgreSQL\nAzure\nErfarenhet av CI/CD',
      },
      {
        key: 'ux',
        title: 'UX-designer (vikariat)',
        description: 'Vikariat på 6 månader.',
        requirements: 'Figma\nAnvändartester',
        status: 'archived',
      },
    ],
    candidates: [
      {
        full_name: 'Elin Fiktiv Sjöberg',
        email: 'elin.sjoberg@example.com',
        linkedin_url: 'https://www.linkedin.com/in/exempel-elin',
        experience_summary: '5 år som frontendutvecklare inom e-handel.',
        cv_text:
          'Frontendutvecklare med fem års erfarenhet. Har byggt e-handelsplattformar i React och TypeScript sedan 2021. Skrev end-to-end-tester i Playwright och införde automatiska tillgänglighetstester enligt WCAG 2.1. Har arbetat i agila team med Scrum. Utbildning: Kandidatexamen i datavetenskap.',
        applications: [{ job: 'fe', stage: 'intervju', next_action: 'Boka intervju med teamet', due: 0 }],
      },
      {
        full_name: 'Jonas Exempel Ek',
        email: 'jonas.ek@example.com',
        experience_summary: 'Fullstack, mest .NET och lite React.',
        cv_text:
          'Systemutvecklare sedan 2019. Arbetar med C# och .NET 8 och bygger REST-API:er för logistikbranschen. Driftsätter i Azure med GitHub Actions. Har även byggt interna verktyg i React. Databaser: PostgreSQL och SQL Server.',
        applications: [
          { job: 'be', stage: 'erbjudande', next_action: 'Skicka avtalsförslag', due: -2 },
          { job: 'fe', stage: 'avslagen', next_action: 'Ge återkoppling', due: -5 },
        ],
      },
      {
        full_name: 'Sara Påhittad Nilsson',
        linkedin_url: 'https://se.linkedin.com/in/exempel-sara',
        experience_summary: 'Nyexaminerad webbutvecklare.',
        cv_text:
          'Nyexaminerad webbutvecklare (YH). Praktik på en webbyrå där jag byggde komponenter i React. Grundläggande kunskaper i TypeScript. Har gjort skolprojekt med Supabase och PostgreSQL. Talar svenska och engelska flytande.',
        applications: [{ job: 'fe', stage: 'ny', next_action: 'Kontakta kandidaten', due: 3 }],
      },
      {
        full_name: 'Ali Testsson',
        email: 'ali.testsson@example.com',
        experience_summary: 'Senior .NET-utvecklare.',
        cv_text: 'Senior utvecklare med tio års erfarenhet av C#, .NET och Azure. Ansvarat för CI/CD-pipelines i Azure DevOps.',
        applications: [{ job: 'be', stage: 'granskning' }],
      },
      {
        full_name: 'Lina Demo Holm',
        experience_summary: 'UX-designer.',
        cv_text: 'UX-designer som arbetar i Figma och leder användartester.',
        applications: [{ job: 'ux', stage: 'anstalld', next_action: 'Introduktion första dagen', due: -10, done: true }],
      },
    ],
  },
  {
    name: 'Fjällvind Bygg & Design AB',
    users: [{ email: 'hr@fjallvind.example.com', full_name: 'Karin Ström' }],
    jobs: [
      {
        key: 'pl',
        title: 'Projektledare bygg',
        description: 'Projektledare för ROT-projekt i Umeå.',
        requirements: 'Erfarenhet av projektledning inom bygg\nB-körkort\nKunskap om AMA',
      },
      {
        key: 'ark',
        title: 'Inredningsarkitekt',
        description: 'Inredningsarkitekt till kontor och offentliga miljöer.',
        requirements: 'Examen inom inredningsarkitektur\nAutoCAD eller Revit\nPortfolio',
      },
    ],
    candidates: [
      {
        full_name: 'Petra Fiktiv Lund',
        email: 'petra.lund@example.com',
        experience_summary: 'Arbetsledare i 8 år.',
        cv_text:
          'Arbetsledare inom bygg i åtta år. Har lett ROT-projekt med upp till 15 medarbetare. Har B-körkort. Gått kurs i AMA Anläggning.',
        applications: [{ job: 'pl', stage: 'intervju', next_action: 'Ta referenser', due: -1 }],
      },
      {
        full_name: 'Hugo Exempel Wik',
        experience_summary: 'Inredningsarkitekt, nyexad.',
        cv_text: 'Nyexaminerad inredningsarkitekt från Konstfack. Arbetar i Revit och SketchUp. Portfolio finns på begäran.',
        applications: [
          { job: 'ark', stage: 'granskning', next_action: 'Be om portfolio', due: 1 },
          { job: 'pl', stage: 'ny' },
        ],
      },
    ],
  },
]

async function must<T>(label: string, p: PromiseLike<{ data: T | null; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await p
  if (error) throw new Error(`${label}: ${error.message}`)
  return data as T
}

async function findUserIdByEmail(email: string): Promise<string | null> {
  const { data, error } = await db.from('profiles').select('id').eq('email', email).maybeSingle()
  if (error) throw error
  return data?.id ?? null
}

async function main() {
  const names = ORGS.map((o) => o.name)
  const existing = await must<{ id: string; name: string }[]>('list orgs', db.from('organizations').select('id, name').in('name', names))

  if (existing.length > 0 && !reset) {
    console.log('Demo data already exists. Run `npm run seed -- --reset` to recreate it.')
    return
  }
  if (reset) {
    for (const org of ORGS) {
      for (const u of org.users) {
        const id = await findUserIdByEmail(u.email)
        if (id) await db.auth.admin.deleteUser(id)
      }
    }
    if (existing.length > 0) {
      await must('delete orgs', db.from('organizations').delete().in('id', existing.map((o) => o.id)))
    }
    console.log('Removed previous demo data.')
  }

  for (const seed of ORGS) {
    const org = await must<{ id: string }>('create org', db.from('organizations').insert({ name: seed.name }).select('id').single())

    for (const u of seed.users) {
      const { error } = await db.auth.admin.createUser({
        email: u.email,
        password,
        email_confirm: true,
        app_metadata: { role: 'customer', organization_id: org.id, full_name: u.full_name },
      })
      if (error) throw new Error(`create user ${u.email}: ${error.message}`)
    }

    const jobIds = new Map<string, string>()
    for (const j of seed.jobs) {
      const job = await must<{ id: string }>(
        'create job',
        db
          .from('jobs')
          .insert({ organization_id: org.id, title: j.title, description: j.description, requirements: j.requirements, status: j.status ?? 'open' })
          .select('id')
          .single(),
      )
      jobIds.set(j.key, job.id)
    }

    for (const c of seed.candidates) {
      const cand = await must<{ id: string }>(
        'create candidate',
        db
          .from('candidates')
          .insert({
            organization_id: org.id,
            full_name: c.full_name,
            email: c.email ?? null,
            linkedin_url: c.linkedin_url ?? null,
            experience_summary: c.experience_summary,
            cv_text: c.cv_text,
          })
          .select('id')
          .single(),
      )
      for (const a of c.applications) {
        await must(
          'create application',
          db.from('applications').insert({
            organization_id: org.id,
            candidate_id: cand.id,
            job_id: jobIds.get(a.job),
            stage: a.stage,
            next_action: a.next_action ?? null,
            next_action_due: a.next_action && a.due !== undefined ? stockholmDate(a.due) : null,
            next_action_done: a.done ?? false,
          }),
        )
      }
    }
    console.log(`Seeded ${seed.name}: ${seed.users.length} users, ${seed.jobs.length} jobs, ${seed.candidates.length} candidates.`)
  }
  console.log('Demo users share the password from SEED_PASSWORD.')
}

main().catch((e: unknown) => {
  console.error((e as Error).message)
  process.exit(1)
})
