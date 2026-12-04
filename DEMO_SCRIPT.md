# Demo script (≈ 5 minutes)

Preparation: run `npm run seed` so the demo has realistic fictional data. Log in before recording
so no password is typed on screen. Don't show `.env.local`, the Supabase dashboard secrets or
the AI key.

| Time | What to show | What to say |
| --- | --- | --- |
| 0:00–0:30 | Login page → board | Small companies recruit in spreadsheets and e-mail and lose track of candidates. KandidatFlow is a minimal ATS that a first customer can start using today: jobs, candidates, a compact board and reminders. |
| 0:30–1:20 | **Administration**: create organization "Demo AB", then **Nytt konto** (customer, generated password shown once) and briefly a second admin | No public sign-up. Accounts are created by a protected server function that checks the caller is an admin. Role and organization are set by the server, never by the user. |
| 1:20–2:30 | Log in as the new customer (other browser window). **Tjänster** → create job with requirements. **Tavla** → **+ Ny kandidat** with LinkedIn link and CV text; show a validation error next to a field | Every candidate is created for a job; one candidate can apply for several jobs and has a separate stage per job. |
| 2:30–3:20 | Seeded org: move a card with the dropdown, drag another card, reload → still there. Filter on job + name ("ELIN" in capitals), clear filters | The dropdown is the accessible way to move cards; drag and drop is an extra. Filters live in the URL so they survive a reload. |
| 3:20–3:50 | Open a card → **Nästa steg**: "Boka intervju", today's date. Show **Idag** and **Försenade** filters | So no candidate is forgotten. Dates use Swedish time; hired/rejected candidates don't show up as reminders. |
| 3:50–4:30 | In the card: **AI-stöd** → Analysera CV. Show supported requirements with quotes, "not found in the provided text", three interview questions | Decision support only: no score or ranking. Name and contact details are removed before sending, quotes are checked against the CV, and CV text is treated as data, not instructions. If no key is configured, explain the approach. |
| 4:30–5:00 | Back as admin: banner "Administratörsläge – du arbetar i …". Mention tests | Isolation is enforced in the database with Row Level Security and composite foreign keys, and tested with real user sessions: customer A cannot read or change customer B's data, even with direct API calls. Next steps: e-mail invites, PDF CVs, custom pipelines. |
