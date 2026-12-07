# KandidatFlow

A mini applicant tracking system (ATS) for small companies that recruit a few roles at a time.
Built as a code test: something a first customer could start using quickly.

- **Customers** (organizations) manage their jobs and candidates and move candidates through a
  compact kanban board: *Ny → Granskning → Intervju → Erbjudande → Anställd / Avslagen*.
- **Platform admins** create organizations and accounts and can work inside any organization on
  the customer's behalf, always with the organization name visible and under their own account.
- **Next step** reminders keep candidates from being forgotten (today / overdue filters).
- **AI CV review** compares pasted CV text with the job requirements and suggests interview
  questions. It is decision support only: no score, no ranking, no automatic decisions.

The UI is in Swedish with an SV / EN language switch; code and documentation are in English.

| Document | Content |
| --- | --- |
| [ASSUMPTIONS.md](ASSUMPTIONS.md) | Product and technical assumptions |
| [TESTING.md](TESTING.md) | How to test, and the checks that were actually run |
| [AI_USAGE.md](AI_USAGE.md) | Where AI tools were used and how the output was verified |
| [DEMO_SCRIPT.md](DEMO_SCRIPT.md) | 5-minute demo script |

## For the reviewer

Live: **<https://kandidatflow.vercel.app>** (the reviewer's admin login is sent by e-mail).

1. Sign in with the admin account. Under **Administration → Arbeta i organisationen** open one of
   the two fictional demo organizations (*Nordljus Tech AB*, *Fjällvind Bygg & Design AB*) to see
   the board, jobs and candidates the way the customer sees them.
2. Optional: create your own organization and a customer account (**+ Nytt konto**) and sign in
   as that customer in a private window. The customer has no admin menu and only sees its own data.
3. Switch the language with **SV / EN** in the top right corner.
4. Code: frontend in `src/`, database schema and security rules (RLS) in `supabase/migrations/`,
   server functions in `supabase/functions/`, tests in `tests/`.

## Beyond the assignment

Added on top of the required features to make the product useful for a first customer:

- **Next step reminders:** each candidate can get a next action with a due date. The board can be
  filtered on *Idag* (today) and *Försenade* (overdue); overdue reminders are shown in red. Dates
  use Swedish time, and hired or rejected candidates don't count as active reminders.
- **Swedish / English:** the whole UI can be switched; the choice is saved and the AI analysis
  answers in the chosen language.
- **One candidate, several jobs:** with a separate stage per job.
- **Accessible board:** every card has a stage dropdown that works with keyboard and screen
  readers; drag and drop is an extra.
- **Filters in the URL:** job, name and reminder filters survive a reload and can be shared.
- **Job archiving** instead of deletion, so candidates and history are kept.
- **Candidate deletion (GDPR):** removes the candidate with all applications, reminders and AI
  analyses.
- **Masked passwords** in all forms and in the "account created" dialog, so they don't show up in
  screenshots or recordings.
- **AI quote verification:** every quote the AI cites is checked against the CV text; a
  requirement is only shown as supported if the quote is really there, otherwise it is marked
  *Kräver kontroll* (needs review).

## AI feature status

The AI CV review is built and deployed, but **no AI key is configured in the public demo**, so the
app clearly says the feature is not configured instead of showing invented results. Implemented
and tested: access control, an atomic per-user rate limit in the database, a timeout covering the
whole response, quote verification and removal of name and contact details before the text is
sent (best effort, so users are asked not to paste sensitive data). The analysis with a real model
has not been tested in the public environment.

## Tech stack

- React 19 + TypeScript (strict) + Vite, Tailwind CSS, TanStack Query, React Router, dnd-kit, zod
- Small built-in i18n (`src/i18n`): Swedish source strings, English dictionary, coverage test
- Supabase: Auth (email + password), Postgres with Row Level Security, Edge Functions (Deno)
- Vitest (unit + integration against a real Supabase project), Playwright (end-to-end)
- Hosting: any static host (Vercel config included)

## Architecture

```
Browser (React SPA, publishable anon key only)
   │  user JWT
   ├──► Supabase PostgREST ──► Postgres (RLS on every table)
   │         jobs / candidates / applications / cv_analyses: organization_id + RLS
   │         composite FKs (id, organization_id) block cross-tenant links
   ├──► Edge Function admin-create-user  (verifies session + admin role, uses service role)
   └──► Edge Function ai-cv-analysis     (reads data with the CALLER's rights, calls the AI provider)
```

**Data model**

| Table | Purpose |
| --- | --- |
| `organizations` | Customer organizations (tenants) |
| `profiles` | One per auth user: `role` (`admin`/`customer`) and `organization_id`. Source of truth for authorization |
| `jobs` | Jobs per organization, `status` `open`/`archived` (archive keeps all data) |
| `candidates` | Candidate profile: name, optional e-mail and LinkedIn, experience summary, CV text |
| `applications` | Candidate ↔ job link with its own `stage` and "next step"; unique per candidate + job |
| `cv_analyses` | Saved AI results (written only by the Edge Function) |
| `ai_request_log` | Server-only log used for AI rate limiting (reserved atomically by `reserve_ai_request`) |

**Database diagram**

```mermaid
erDiagram
    AUTH_USERS ||--o| PROFILES : "has profile"
    ORGANIZATIONS |o--o{ PROFILES : "customer users"
    ORGANIZATIONS ||--o{ JOBS : has
    ORGANIZATIONS ||--o{ CANDIDATES : has
    ORGANIZATIONS ||--o{ APPLICATIONS : has
    CANDIDATES ||--o{ APPLICATIONS : "applies via"
    JOBS ||--o{ APPLICATIONS : receives
    APPLICATIONS ||--o{ CV_ANALYSES : "AI results"
    AUTH_USERS ||--o{ AI_REQUEST_LOG : "rate limit"

    AUTH_USERS {
        uuid id PK "Supabase Auth"
        text email
        jsonb raw_app_meta_data "role, organization_id (server-written)"
    }
    PROFILES {
        uuid id PK "FK auth.users"
        text role "admin | customer"
        uuid organization_id FK "null for admins"
        text full_name
        text email
    }
    ORGANIZATIONS {
        uuid id PK
        text name "unique, case-insensitive"
    }
    JOBS {
        uuid id PK
        uuid organization_id FK
        text title
        text description
        text requirements
        text status "open | archived"
    }
    CANDIDATES {
        uuid id PK
        uuid organization_id FK
        text full_name
        text email "optional"
        text linkedin_url "optional, https linkedin.com only"
        text experience_summary
        text cv_text
    }
    APPLICATIONS {
        uuid id PK
        uuid organization_id FK
        uuid candidate_id FK "composite FK with organization_id"
        uuid job_id FK "composite FK with organization_id"
        text stage "ny ... avslagen"
        text next_action "Next step"
        date next_action_due "calendar date, Stockholm"
        boolean next_action_done
    }
    CV_ANALYSES {
        uuid id PK
        uuid organization_id FK
        uuid application_id FK "composite FK with organization_id"
        jsonb result
        text model
    }
    AI_REQUEST_LOG {
        bigint id PK
        uuid user_id FK
        timestamptz created_at
    }
```

All tenant tables also have `created_at` / `updated_at` (and `created_by` where useful).
`applications` and `cv_analyses` reference their candidate, job and application through
**composite foreign keys `(id, organization_id)`**, so a row can never point to data in another
organization. `(candidate_id, job_id)` is unique: a candidate is linked to a job at most once.

**Security model (short)**

- RLS is enabled on all tables. Customers can only access rows with their own `organization_id`;
  admins can access all organizations. Authorization reads `public.profiles`, never user-editable
  metadata.
- Clients have no write access to `profiles`; roles and organizations can only be set by the
  server. Column-level grants stop clients from changing `organization_id`, `created_by` and links.
- Composite foreign keys make it impossible (even for admins) to link a candidate and a job from
  different organizations.
- Accounts are created only by the `admin-create-user` Edge Function. It validates the caller's
  session with Supabase Auth, checks the admin role in `profiles`, then creates the user with
  trusted `app_metadata` (writable only with the service role). A database trigger on
  `auth.users` creates the profile as soon as valid `app_metadata` is present; a customer without
  an organization is rejected. An auth user without trusted metadata gets no profile and therefore
  has no access at all (every RLS check reads `profiles`). If the profile is missing after
  creation, the function deletes the auth user again, so there are no half-created accounts.
- Public sign-up is disabled. The first admin is created locally with the service role key
  (`npm run create-admin`), so there is no endpoint that can grant admin rights.
- Secret keys (service role, AI key) are only used in Edge Functions and local scripts.

## Local setup

Requirements: Node.js 22.18+, a Supabase project (the free plan is enough) and the Supabase CLI
(installed as a dev dependency, run with `npx supabase`).

```bash
npm install
cp .env.example .env.local      # fill in the values (never commit this file)
```

### 1. Supabase project

1. Create a project at <https://supabase.com> (region e.g. `eu-north-1`, Stockholm).
2. **Authentication → Sign In / Providers**: turn **off** "Allow new users to sign up". Keep the
   email provider on. (`supabase/config.jsonc` has the same settings for a local stack.)
3. Link the CLI and apply the migrations:

   ```bash
   npx supabase login
   npx supabase link --project-ref <project-ref>
   npx supabase db push --remote
   ```

4. Deploy the Edge Functions:

   ```bash
   npx supabase functions deploy admin-create-user --no-verify-jwt --use-api
   npx supabase functions deploy ai-cv-analysis --no-verify-jwt --use-api
   ```

   Both functions verify the session themselves (`auth.getUser`) and check the role in
   `public.profiles`.

5. Optional, for the AI feature (Google Gemini has a free tier; Anthropic is also supported):

   ```bash
   npx supabase secrets set AI_PROVIDER=gemini AI_API_KEY=<your key>
   # optional: AI_MODEL=<model id>
   ```

   Without a key the app shows "AI-funktionen är inte konfigurerad" and everything else works.

6. Put the project URL and the **anon / publishable** key in `.env.local` as `VITE_SUPABASE_URL`
   and `VITE_SUPABASE_ANON_KEY`. For the scripts and integration tests also add
   `SUPABASE_SERVICE_ROLE_KEY` (server-side only; never prefix it with `VITE_`).

### 2. Create the first admin

```bash
# in .env.local: ADMIN_EMAIL, ADMIN_PASSWORD (min 10 chars), ADMIN_FULL_NAME
npm run create-admin
```

Further admins and customer accounts are created in the app (**Administration → Nytt konto**).

### 3. Demo data (optional, explicit)

```bash
# in .env.local: SEED_PASSWORD (min 10 chars)
npm run seed            # two fictional organizations with users, jobs and candidates
npm run seed -- --reset # recreate only the demo organizations and demo users
```

The seed never runs automatically. All names, companies and e-mail addresses are fictional
(`*.example.com`).

### 4. Run

```bash
npm run dev        # http://localhost:5173
```

## Quality checks

```bash
npm run typecheck
npm run lint
npm test                    # unit tests
npm run test:integration    # security / tenant isolation against the real Supabase project
npm run test:e2e            # Playwright: full user journey through the UI
E2E_BASE_URL=https://<deployed-url> npm run test:e2e   # same tests against a deployed frontend
npm run build
```

Integration and e2e tests create their own temporary organizations and users and delete them
afterwards. See [TESTING.md](TESTING.md).

## Deployment (Vercel)

1. Import the repository in Vercel (framework preset: Vite).
2. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as environment variables.
3. Deploy. `vercel.json` rewrites all routes to `index.html` so deep links work.
4. In Supabase **Authentication → URL Configuration**, set the Site URL to the deployed URL.

## Limitations

- No password reset by e-mail in the MVP (an admin creates accounts and hands over the initial
  password). Users can't change e-mail.
- CV is pasted as text; PDF upload / parsing is not implemented.
- No public job board, e-mail or calendar integration.
- Supabase free projects pause after 7 days without activity and need to be resumed in the
  dashboard.
