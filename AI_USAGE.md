# AI usage

The assignment asked to build as much as possible with AI tools. This file records where AI was
used and how its output was checked.

## Tools

- **Claude Code** (AI coding agent) was used to generate most of the code from a written
  specification: the SQL migration and RLS policies, the Edge Functions, the React UI, the tests,
  the seed script and drafts of the documentation.
- **Google Gemini** (via API) is the default model behind the in-app CV review feature.

<!-- Author: add your own notes here – how you wrote the specification, which decisions you made
     and what you changed after reviewing the generated code. -->

## Verification of generated code

Code was not accepted just because it compiled or looked finished:

- Typecheck (strict TypeScript), lint and production build on each iteration, without disabling
  rules to hide errors.
- Integration tests against the real Supabase project using real user sessions (not the service
  key and not mocks): tenant isolation, forbidden writes verified by re-reading the data, role
  escalation attempts, cross-tenant links, unauthenticated access, admin-only account creation and
  input validation.
- An end-to-end test in a real browser (Playwright) for the full user journey.
- A secret scan of tracked files and git history before publishing.

The exact commands and results are in [TESTING.md](TESTING.md).

## AI inside the product

The CV review feature is deliberately narrow:

- Input: job description and requirements plus the pasted CV text. The candidate's name, e-mail
  addresses, phone numbers and links are removed on the server before the text is sent.
- Output, validated against a schema: a summary, requirements supported by verbatim quotes,
  requirements *not found in the provided text*, and three interview questions.
- Quotes are checked against the CV text and flagged in the UI if they can't be found verbatim.
- No scores, rankings, automatic rejections or stage changes. The UI labels the result as decision
  support that a human must verify.
- CV and job text are treated as data (prompt-injection defence). Requests are rate limited, and
  timeouts, provider errors and invalid output are shown as clear messages with a retry option.
