# Demo script (≈ 5 minutes)

## Before recording

- Run `npm run seed` so the demo has realistic fictional data.
- **Sign in before you start recording** in every browser window you will show (one window as
  admin, one private window as the customer). No password is typed on screen.
- Create the demo customer account **before recording** (Administration → **+ Nytt konto**). In
  the video you only show the masked fields: the initial password is hidden by default and stays
  hidden in the "Kontot skapades" dialog unless you click **Visa**. **Never click Visa while
  recording.** If you want to show account creation live, pause the recording while you hand
  over or copy the password.
- Don't show `.env.local`, the Supabase dashboard, secrets or the AI key.
- After recording, if a real password was visible by mistake, create a new password for that
  account before sending the video.

## Script

| Time | What to show | What to say |
| --- | --- | --- |
| 0:00–0:30 | Board of the seeded organization | Small companies recruit in spreadsheets and e-mail and lose track of candidates. KandidatFlow is a minimal ATS a first customer can start using today: jobs, candidates, a compact board and reminders. |
| 0:30–1:20 | **Administration**: the organizations, **+ Nytt konto** dialog with the masked password field (don't submit, or use the account created before recording). Mention the SV/EN switch in the header | No public sign-up. Accounts are created by a protected server function that checks the caller is an admin. Role and organization are set by the server, never by the user. Passwords are masked by default. |
| 1:20–2:30 | Customer window (already signed in). **Tjänster** → create a job with requirements. **Tavla** → **+ Ny kandidat** with LinkedIn link and CV text; show a validation error next to a field | Every candidate is created for a job; one candidate can apply for several jobs and has a separate stage per job. |
| 2:30–3:20 | Move a card with the dropdown, drag another card, reload → still there. Filter on job + name ("ELIN" in capitals), clear filters | The dropdown is the accessible way to move cards; drag and drop is an extra. Filters live in the URL so they survive a reload. |
| 3:20–3:50 | Open a card → **Nästa steg**: "Boka intervju", today's date. Show **Idag** and **Försenade** | So no candidate is forgotten. Dates use Swedish time; hired or rejected candidates don't count as active reminders. |
| 3:50–4:30 | In the card: **AI-stöd** (see below) | See the AI section below. |
| 4:30–5:00 | Admin window: banner "Administratörsläge – du arbetar i …". Mention the tests | Isolation is enforced in the database with Row Level Security and composite foreign keys, and tested with real user sessions: customer A cannot read or change customer B's data, even with direct API calls. Next steps: e-mail invitations, PDF CVs, custom pipelines. |

## AI section

**If an AI key is configured:** click **Analysera CV**. Show the summary, requirements with
quotes, requirements marked **Kräver kontroll** (the AI's quote was not found verbatim in the CV),
"not found in the provided text" and the three interview questions. Say: decision support only,
no score or ranking; name and contact details are filtered out before sending (best effort, so
users are told not to paste sensitive data); every quote is checked against the CV; CV text is
treated as data, not instructions.

**If no key is configured (the deployed demo at the time of writing):** show the message
"AI-funktionen är inte konfigurerad på servern ännu". Suggested explanation:

> "The AI feature is built and deployed, but no AI key is configured in this demo environment, so
> the app says so instead of showing invented results. With a key, the server function checks
> that the user may see the application, filters out the candidate's name and contact details,
> sends the CV and job text as data to the model, validates the answer against a schema and
> checks every quote against the CV. A requirement is only shown as supported when a quote is
> found verbatim; otherwise it is marked 'needs review'. There is no score and no automatic
> decision, and requests are rate limited per user."
