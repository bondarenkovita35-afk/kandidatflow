# Testing

## Commands

```bash
npm run typecheck           # strict TypeScript (app, scripts, tests)
npm run lint                # oxlint, warnings fail the run
npm test                    # unit tests (no network)
npm run test:integration    # against a real Supabase project (needs .env.local)
npm run test:e2e            # Playwright: local dev server + real Supabase project (needs .env.local)
npm run build
```

Against a deployed frontend (no local dev server is started):

```bash
E2E_BASE_URL=https://kandidatflow.vercel.app npm run test:e2e
# PowerShell: $env:E2E_BASE_URL='https://kandidatflow.vercel.app'; npm run test:e2e
```

### Configuration

Integration and e2e tests need `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and
`SUPABASE_SERVICE_ROLE_KEY` in `.env.local`. The configuration is checked **before** any client
is created: without it the tests are reported as **skipped** (e.g. `npm run test:e2e -- --list`
lists the tests and a run reports "skipped"); nothing is faked.

The tests create their own temporary organizations and users with random names
(`*@kandidatflow-test.example.com`, `E2E Org <random>`) and delete them afterwards. They never
touch the seeded demo data.

## How security is tested

Security tests use **real user sessions** (e-mail + password sign-in with the anon key), exactly
like the browser does. The service role key is only used to set up test data and to re-read the
database afterwards, to prove that a forbidden write really did not change anything. Nothing in
the security tests is mocked. The only simulated part in the whole suite is the external AI
provider's network behaviour in the timeout unit tests.

## Results of the last run (2026-12-04)

| Check | Target | Result |
| --- | --- | --- |
| `npm run typecheck` | – | passed |
| `npm run lint` | – | passed, 0 warnings |
| `npm test` | – | 29 / 29 passed |
| `npm run test:integration` | deployed Supabase project | 18 / 18 passed |
| `npm run test:e2e` | **local** frontend (Vite dev server) + deployed Supabase project | 4 / 4 passed (Chromium) |
| `npm run test:e2e -- --list` and a run without `.env.local` | – | lists 4 tests / 4 skipped, no crash |
| `npm run build` | – | passed |
| E2E against **https://kandidatflow.vercel.app** (`E2E_BASE_URL`) | deployed frontend | **not yet run** – see below |
| Manual check of the deployed site | deployed frontend | login page, redirect of deep links to login, SV/EN switch on the board; no console errors; no secret key in the JS bundle |

The local e2e run exercises the same frontend code that is deployed, against the same Supabase
project, but it is not a test of the deployed frontend itself. The run against the deployed site
is done with the `E2E_BASE_URL` command above and its result is recorded here when it has been
run.

## Coverage of the test scenarios

| # | Scenario | Where |
| --- | --- | --- |
| 1–3 | Admin creates an organization, a customer account and another admin | integration (`1–3, 10`), e2e |
| 2 | Customer logs in and lands on the board, no admin menu | e2e |
| 4 | Customer creates jobs | integration, e2e |
| 5–6 | Candidate created for a job, starts in *Ny*; validation messages next to fields, input kept | integration, e2e, unit (validation) |
| 7 | Stage change persists after reload (waits for the server response) | integration, e2e |
| 8 | Job + name filters combined, case-insensitive, kept in the URL after reload | e2e |
| 9 | Same candidate on two jobs with independent stages; duplicate link rejected | integration, e2e |
| 10 | Admin works inside an organization, name always shown | integration, e2e |
| 11 | Customer A cannot read B's data | integration |
| 12 | A cannot update, delete or insert B's data by direct API requests (verified unchanged) | integration |
| 13 | Candidate and job from different organizations cannot be linked | integration |
| 14 | Customer cannot change role or organization, create profiles or call the account function | integration |
| 15 | Unauthenticated requests get no data; deep links redirect to login | integration, e2e |
| 16 | Input validation; no partial accounts on failure; backend outage shows a clear message; **only the jobs request failing shows an error with retry, not an empty board** | integration, unit, e2e |
| 17 | Next step: overdue highlighted, *Idag* / *Försenade* filters, Stockholm dates, closed stages not active | unit, e2e |
| 18 | AI function checks access and reports "not configured" honestly | integration, e2e |
| – | Auth users without trusted metadata get no profile and no access; customer without organization rejected | integration |
| – | **AI rate limit is atomic**: 8 parallel requests → exactly 1 passes the 10 s gap; 6 parallel requests with a cap of 3 → exactly 3 pass; clients cannot call the reservation function | integration |
| – | **AI timeout covers the whole response**: slow headers and a stalled body both end in a timeout; provider HTTP errors are reported | unit |
| – | **Requirement status**: shown as supported only if at least one quote was verified, otherwise "Kräver kontroll" | unit |
| – | **CV redaction**: Swedish and Cyrillic names (Unicode word boundaries, whole words only, hyphenated names), year ranges and dates are not taken for phone numbers, common phone formats are removed, e-mail and links removed | unit |
| – | Prompt-injection delimiters neutralised, quotes verified against the CV | unit |
| – | **Passwords masked**: the initial password field is `type=password`; the "account created" dialog doesn't show the password until "Visa" is clicked | e2e |
| – | **SV / EN switch**: every translatable string has an English translation with the same placeholders; switching works, survives a reload and sets `<html lang>` | unit, e2e |

## Not covered automatically

- **AI analysis with a real model**: no AI key is configured in the deployed project, so the
  analysis itself (model output, rendering of a real result) is not tested end to end. Covered:
  access control, the honest "not configured" state, atomic rate limiting, timeout handling,
  output-schema-independent logic (quote verification, requirement status) and redaction.
- **Drag and drop** on the board is not automated. The accessible stage dropdown, which uses the
  same mutation, is covered.
- Only Chromium is tested. The mobile layout is covered by one test (390 × 844) and visually.
