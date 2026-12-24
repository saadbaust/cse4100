# Project rules

Read `docs/SPEC.md` first. It is the full specification. `docs/DECISIONS.md` records later agreements with the owner and wins where the two differ. `docs/PLAN.md` has the tables, pages and folder layout.

## Working with the owner

- Build one phase at a time (SPEC section 12). Open a pull request, update `docs/PROGRESS.md`, then stop until the owner says "next".
- The owner works mostly from a phone. Give one action per step, and check current official docs before naming a button.
- Never ask the owner to add or edit a Vercel variable.
- Say plainly what was not tested. Only claim what was run.
- Don't add features that are not in the spec. Suggest them.

## This repository is public

- Never commit real names, IDs, emails, phone numbers, logos, forms, rubrics or secrets. Anything pushed must be treated as permanently public.
- Nothing specific to the department, course, semester or people goes in the code. The footer credit is the only exception. `docs/SPEC.md` may name the department.
- The three empty forms in `forms/` are the only exception, by the owner's choice. They may hold words such as `{{student}}`, but never a filled-in name, ID, phone number or email. The app reads them from there, for all semesters, so a change is live after the next deployment.
- Tests create invented data while they run.
- If real data is committed by mistake, stop and tell the owner. Deleting it does not remove it from the history.

## Code

- TypeScript strict mode. Zod validates every input on the server.
- Check permission on the server for every page, action, API route and file, using the current database state.
- All data access goes through `src/server`. Pages and components never query the database directly.
- Every query for semester or team data is scoped to what the signed-in person may see.
- Anything that must happen once (approve, send email, daily job) is protected by a database constraint, not only by a disabled button.
- Migrations change structure only. Never edit a migration that has reached `main`; add a new one.
- Never log secrets, tokens, phone numbers or ID card addresses.
- Store times in UTC. Show them in Asia/Dhaka.
- Keep dependencies few.
