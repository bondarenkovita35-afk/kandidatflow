# Testing

## Commands

```bash
npm run typecheck           # strict TypeScript (app, scripts, tests)
npm run lint                # oxlint, warnings fail the run
npm test                    # unit tests (no network)
npm run test:integration    # against a real Supabase project (needs .env.local)
npm run test:e2e            # Playwright, real browser + real Supabase project (needs .env.local)
npm run build
```

Integration and e2e tests need `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and
`SUPABASE_SERVICE_ROLE_KEY` in `.env.local`. Without them they are skipped, not faked.

They create their own organizations and users with random names
(`*@kandidatflow-test.example.com`) and delete them afterwards.

## How security is tested

Security tests use **real user sessions** (e-mail + password sign-in with the anon key), exactly
like the browser does. The service role key is only used to set up test data and to re-read the
database afterwards, to prove that a forbidden write really did not change anything. Nothing in the
security tests is mocked.

## Results of the last run (2026-12-04, against the deployed Supabase project)

| Check | Result |
| --- | --- |
| `npm run typecheck` | passed |
| `npm run lint` | passed, 0 warnings |
| `npm test` | 18 / 18 passed |
| `npm run test:integration` | 17 / 17 passed |
| `npm run test:e2e` | 2 / 2 passed (Chromium) |
| `npm run build` | passed |

## Coverage of the test scenarios

| # | Scenario | Where |
| --- | --- | --- |
| 1–3 | Admin creates an organization, a customer account and another admin | integration (`1–3, 10`), e2e |
| 2 | Customer logs in and lands on the board, no admin menu | e2e |
| 4 | Customer creates jobs | integration, e2e |
| 5–6 | Candidate created for a job, starts in *Ny*; validation messages next to fields, input kept | integration, e2e, unit (validation) |
| 7 | Stage change persists after reload | integration, e2e |
| 8 | Job + name filters combined, case-insensitive, kept in the URL after reload | e2e |
| 9 | Same candidate on two jobs with independent stages; duplicate link rejected | integration, e2e |
| 10 | Admin works inside an organization, name always shown | integration, e2e |
| 11 | Customer A cannot read B's data | integration |
| 12 | A cannot update, delete or insert B's data by direct API requests (verified unchanged) | integration |
| 13 | Candidate and job from different organizations cannot be linked | integration |
| 14 | Customer cannot change role or organization, create profiles or call the account function | integration |
| 15 | Unauthenticated requests get no data; deep links redirect to login | integration, e2e |
| 16 | Input validation; no partial accounts on failure; backend outage shows a clear message | integration, unit, e2e (mobile viewport) |
| 17 | Next step: overdue highlighted, *Idag* / *Försenade* filters, Stockholm dates, closed stages not active | unit, e2e |
| 18 | AI function checks access and reports "not configured" honestly | integration, e2e |
| – | Auth users without trusted metadata get no profile and no access; customer without organization rejected | integration |
| – | Prompt-injection delimiters neutralised, contact details removed, quotes verified | unit |

## Not covered automatically

- **AI analysis with a real model**: no AI key is configured in the deployed project at the time
  of this run, so tests only cover access control and the honest "not configured" state. With a
  key, the analysis has to be checked by hand (see `DEMO_SCRIPT.md`).
- **Drag and drop** on the board is not automated. The accessible stage dropdown, which uses the
  same mutation, is covered.
- Only Chromium is tested. The mobile layout is checked in one test (390 × 844) and visually.
