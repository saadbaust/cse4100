# Build prompt: CSE 4100 Industrial Attachment App

You are building a production web app for the Department of CSE, BAUST (Bangladesh). I am the course teacher and super admin. This file is the full specification. Read all of it before you write any code.

## 1. How to work with me

1. Build **phase by phase** (section 12). Finish one phase, then **stop and wait** for me to say "next".
2. I work mostly from a phone. I push nothing by hand: you commit to a branch and open a pull request, I merge it, and Vercel deploys `main`.
3. I had bad experiences with environment variables. **Never ask me to add or edit a variable in Vercel.** See section 4.
4. When I must do something outside the code (GitHub, Vercel, Neon, Google Cloud), guide me step by step: which page to open, which button to press, what to copy, where to paste it. One action per step. Check the current official docs first, because button names change.
5. At the end of each phase, give me:
   - what now works
   - the exact steps I must do, if any
   - a short checklist to test on the live site
   - anything you could not finish or verify
6. Say plainly when something is untested. Never claim that something works unless you ran it.
7. If this file is unclear or two rules conflict, ask me. For small details, choose the sensible option and record it in `docs/DECISIONS.md`.
8. Do not add features that are not in this file. Suggest them instead.

### Files I will give you later

I will share a Google Drive link. **Ask me for it at the start of Phase 3**, and list exactly what you need:

- BAUST logo and CSE department banner
- student list format (column names)
- the student form for the departmental pad
- the company marking rubric
- the company email text

If you can't open the Drive link, tell me and ask me to attach the files in this chat instead. If I don't have something yet, use a clearly marked placeholder and continue.

Use these files only to understand the formats and to guide me in uploading them through the app. **Do not commit any of them to the repo** (see section 4A).

## 2. What the app does

Students of CSE 4100 spend at least two weeks at an IT company. The app replaces my Excel sheet. It registers teams, tracks where each student goes, emails companies, prints forms, and collects photos and documents.

It is a **tracking system**. There is **no marking or grading** anywhere.

## 3. Tech stack

- Next.js (App Router) with TypeScript in strict mode, one project, no separate backend
- Tailwind CSS
- Neon PostgreSQL with Drizzle ORM, using a driver that supports interactive transactions
- Auth.js with Google login
- Google Drive API for files, Gmail API for email
- Zod to validate all input on the server
- Vitest for unit and integration tests, Playwright for browser tests
- Hosted on Vercel Hobby, code in a private GitHub repo

Use current stable versions and check their official docs before using an API you are unsure of. Keep dependencies few.

## 4. Zero-variable setup

- I connect Neon from Vercel's **Storage** tab, which adds `DATABASE_URL` automatically. That is the only variable the app may need.
- Without a database, the app must still build and show a friendly page explaining how to connect Neon and redeploy.
- Database migrations run automatically, guarded by a lock so that two runs can't collide. Preview deployments must never migrate the production database.
- The app generates its own session secret and stores it in the database.
- Google Client ID, Client Secret and refresh tokens are entered or obtained in the wizard and stored **encrypted** (AES-256-GCM). Derive the encryption key from `DATABASE_URL` with HKDF.
- If the database password changes, those values can't be decrypted. Detect this and show a recovery page. It accepts the **recovery code** that the wizard shows once at the end (store only its hash) and lets me enter the Google values again.
- Build Google redirect addresses from the production domain, not from preview addresses. Tell me that login works only on the production site.

### Setup wizard at `/setup`

1. **Database:** automatic check
2. **Google login:** full Google Cloud Console guide on the page, a **Copy** button for each address, and two fields for Client ID and Secret
3. **Super admin:** the first person to sign in during setup becomes super admin
4. **Google Drive:** connect, then create and delete a test file
5. **Company email:** connect, then send me a test email
6. **App details and first semester:** app title, department name, logo, banner, semester name, course code, dates, student list

Every step has a **Test** button and explains failures in plain words. Progress is saved, so I can leave and return. Steps 4 to 6 can be skipped and done later in Settings. Once a super admin exists, only that person can open the wizard. When setup is finished, `/setup` is closed permanently.

The Google Cloud guide must cover: creating the project, app name and support email, user type **External**, creating a **Web application** client, pasting the redirect addresses, enabling the Drive and Gmail APIs, and pressing **Publish app**. Explain why publishing matters: in Testing mode, refresh tokens expire after 7 days, so Drive and email would stop working.

## 4A. The repo holds code only, the database holds all data

**Nothing specific to our department, course, semester or people may be written in the code or committed to the repo.** A new deployment starts empty, and everything is entered through the wizard or Settings.

| Kept in | What |
|---|---|
| **Repo** | Code, database structure (migrations), tests, documentation |
| **Database** | Semesters, students, teams, companies, teachers and contacts, course code, dates, notices, app title and department name, email templates, form and rubric content, logo and banner, settings, encrypted Google values, logs, links to Drive files |
| **Google Drive** | Uploaded documents, photos, ID cards, reports, backups |

- The only exception is the developer credit in the footer (section 11), which is written in the code.
- The logo and banner are uploaded in Settings, resized, stored in the database and served with caching. The repo has only a neutral placeholder.
- Email, form and rubric templates are edited in Settings. The repo may hold only generic starter text with placeholders.
- Tests and local development create **invented** data while running. Never use real names, IDs, emails or phone numbers.
- Migrations change structure only. They never insert real data.
- `.gitignore` must block `.env*`, spreadsheets, CSV files, PDFs, images outside the placeholder folder, database dumps and local databases.
- CI must fail if a secret or one of those file types is committed.
- If real data is ever committed by mistake, stop and tell me. Deleting the file is not enough, because it stays in the Git history.

## 5. Roles

| Action | Super admin | Course teacher | Team leader |
|---|---|---|---|
| Create, open, close and archive semesters | Yes | No | No |
| Add or remove teachers and super admins | Yes | No | No |
| Connect Google accounts, edit templates, logo and app details | Yes | No | No |
| Upload and edit student list | Yes | Own semesters | No |
| Approve teams, send emails, check files | Yes | Own semesters | No |
| See a semester | All | Assigned only | Own team only |

- Super admins can add another super admin. The last super admin can't be removed.
- Teachers are added by Google email and assigned to semesters. They sign in with Google.
- **Only the team leader logs in.** Members never need an account.

## 6. Semesters

- Everything belongs to a semester: students, teams, teachers, notices, dates and Drive folder.
- Group numbers restart from 1 each semester.
- A new semester copies templates and settings from the previous one.
- An archived semester is read-only but still searchable.
- The company list is shared across semesters, with a history of which teams went there.
- A student who retakes the course is added to the new list. Old records don't change.
- Registration opens and closes by date, and I also have a manual switch.

**Student list:** upload `.xlsx` or `.csv`, map the columns, preview, and see errors and duplicates before saving. I can also add, edit or remove one student by hand. A student in an approved team can't be deleted.

## 7. Registration and approval

### Leader's steps

1. Sign in with Google.
2. Enter the course code. After 5 wrong tries, that account waits 30 minutes.
3. Fill in the form:
   - **Team:** own student ID, own phone, members (none or many), and "We can take more members"
   - **ID card photo:** the **leader's only**, required
   - **Company:** name, website, address, HR or contact person, designation, official email, phone, type of work, start date, end date. The dates must cover at least 14 days. The leader can pick a saved company or add a new one.
4. Submit, then see "Waiting for approval".

Students are chosen from a **searchable dropdown** built from the uploaded list:

- It works only after the correct course code, needs 3 or more characters, returns at most 10 results, and shows only ID and name.
- Students in an approved team are shown as "Assigned" and can't be selected.
- Students in another pending team can be selected, but I see a conflict.

### Rules

- One Google account can have one active registration per semester.
- **IDs lock only on approval, not on submission.** Enforce this with a unique constraint on (semester, student) inside a transaction, so that two approvals at the same moment can't both take a student.
- If more than 30 registrations arrive in an hour, pause registration and alert the admins.
- Record the Google email, time and IP address of each submission.

### Approval screen

Shows the ID card photo beside the selected name and ID, all members, company details, and any conflict side by side with the other team and both phone numbers. It warns when the company email uses a free provider such as Gmail, and when the company has never been used before.

Checklist: ID card matches, no objection from the class group, company verified.

- **Approve:** assigns the next group number, locks the students, creates the Drive folder and moves the ID card into it. From then on, only that Google account can open the team page.
- **Reject:** needs a reason, deletes the ID card photo, and lets the leader correct and resubmit.
- **Undo approval:** frees the students. If the company was already emailed, warn me first.
- I can block a Google account that sends fake requests, and reject several registrations at once.

After approval, the leader can't edit anything directly. Changes to members or company are **requests** that I approve. I can also change the leader or the team's login email.

## 8. Tracking

Status order:

`Pending → Approved → Emailed → Confirmed → Documents ready → Collected → Photos submitted → Documents submitted → Complete`

| Step | Who completes it |
|---|---|
| Approved | Admin |
| Emailed | Automatic when the email is sent |
| Confirmed | Admin, when the company replies |
| Documents ready | Admin, after printing and signing |
| Collected | Admin, when the team takes the forms |
| Photos and documents submitted | Admin accepts the uploads |
| Complete | Admin, after the company's sealed rubric is received |

- If the company refuses, mark **Company declined**. The team stays, and the leader enters a new company for approval.
- A team with no reply 5 days after the email is highlighted, with a **Send reminder** button.
- Each team has private admin notes and a full history.
- The rubric comes back in a **sealed envelope**. Students never see or upload it. The admin ticks "Rubric received".

### Company email

- Uses a template with placeholders. It introduces the students and asks for permission. No attachments.
- It can't be sent until "Company verified" is ticked.
- Always shows a preview that I can edit. Nothing goes to a company automatically.
- If two approved teams chose the same company, offer one combined email.
- If sending fails, show why, and offer **Copy email** and **Mark as sent**.

### Printed forms

One form per student with name, ID, company and dates filled in, designed to print on the departmental pad (adjustable top margin). One button prints the whole team. Forms are signed and carried by hand. The rubric prints the same way.

### Uploads by the leader

Per member: completion certificate and signed form. Per team: 3 to 5 photos and one report. Allow PDF, JPG and PNG, up to 10 MB each.

- Compress photos in the browser before upload. If a phone photo format can't be read, explain how to fix it.
- The admin accepts each file or returns it with a comment. A returned file can be replaced.
- After the deadline, files are still accepted but marked **Late**.
- Show the leader a confirmation with date and time for every upload.

## 9. Files in Google Drive

- Connect one Google account (my BAUST account) with the `drive.file` scope only. A different account can be connected later.
- Vercel limits request size, so upload **directly from the browser to Drive** with a resumable session created by the server. Afterwards the server checks the real file type, size and folder, and deletes anything invalid.
- Never make a Drive file public. Admins view files through the app after a permission check.
- Folder layout:

```
CSE 4100 - Winter 2027
  _Pending
  _Backups
  Group 03 - Company Name
    ID Card/     StudentID_Name_IDCard.jpg
    Documents/   StudentID_Name_Certificate.pdf
    Photos/
    Report/
```

- Clean every file and folder name.
- ID card photos are visible only to that semester's admins. At the end of the semester, one button deletes them all. Offer a file export that leaves them out.

## 10. Other features

- **Not-assigned list** with **Copy for CR**: a ready message listing students without a team, the deadline, and teams that can take more members.
- **Copy pending teams for CR**, so that the class can object before I approve.
- **Copy missing documents for CR.**
- **Automatic emails to leaders:** approved, rejected with reason, documents ready, file returned, deadline in 3 days.
- **Presentation schedule:** date, time and room per team, visible to the leader.
- **Notices** with optional sample files.
- **Print or PDF list** of teams and companies.
- **Activity log:** who did what and when.
- **Daily job** (Vercel Hobby allows daily cron): deadline emails, no-reply check, and a database backup to `_Backups`, keeping the last 30. Backups leave out secrets. The job must be safe if anyone calls its address, because it runs at most once a day.

**Not in this version:** CV applications, marks, chat, company logins, mobile app.

## 11. Design

Match our existing "Course Choice" app: clean, white, professional, department green.

| Token | Value |
|---|---|
| Main green | `#0A7A3B`, hover `#075A2B` |
| Light green | `#E3F3E9` |
| Page background | `#F8FAFC` |
| Cards | white, border `#E2E8F0`, radius 8 to 14 px |
| Text | `#0F172A`, secondary `#526076` |
| Warning | background `#FDF1D8`, text `#744B00` |
| Error text | `#9C2F1B` |
| Info label | background `#E6EEF8`, text `#1F4E87` |
| Font | Geist |

**Home (public):** green line on top, then a header with the BAUST logo, "Industrial Attachment" and "Department of CSE, BAUST". The main item is a centered login card: CSE banner (shown whole, never cropped), title, "CSE 4100", semester with an open or closed label, closing date, and a large **Sign in with Google** button that follows Google's branding rules. Below or beside it: contact details of the course teachers, important dates, and three short "How it works" steps. On a phone, login comes first. Contacts come from the semester's teacher list. Each teacher chooses whether to show a phone number; it is hidden by default. No student data on this page.

**Footer (every page, public and signed in):** small centered text, "Dept of CSE. Developed by **Saad Ahmed**", with the name linking to `https://saadbaust.github.io`. Open it in a new tab with `rel="noopener"`. Don't show the footer on printed forms, the rubric or printed lists.

**Admin:** side menu (Teams, Students, Companies, Presentations, Notices, Settings). The Teams page has a summary (assigned, pending, without a team), search by ID, name or company, filters, and a table: Group, Company, Leader with number of students, Status, Missing.

**Leader:** phone first. A green card says what to do now, then all steps with dates, then **Upload photos and documents**.

- Everything must work at 360 px width. On phones, admin tables become cards or scroll inside their own box.
- Buttons are at least 44 px high. Meet WCAG AA contrast. Support keyboard use and visible focus. Label every field.
- Use clear, simple English. Every page has loading, empty and error states.
- Show dates in Asia/Dhaka time, such as "10 Jan 2027, 5:00 pm".

## 12. Phases

**Phase 0: Plan.** Save this file as `docs/SPEC.md`. Create `CLAUDE.md` (project rules), `docs/PROGRESS.md` and `docs/DECISIONS.md`. Show me the database tables, page list and folder structure. Ask any questions. No app code yet.

**Phase 1: Skeleton and deploy.** Project, design tokens, layouts, empty pages, database connection, migrations, CI for type check, lint and tests. Then guide me to import the repo in Vercel, connect Neon, and redeploy.

**Phase 2: Setup wizard and Google login.** Wizard steps 1 to 3, sessions, roles, recovery code. Guide me through Google Cloud Console and **publishing**. Stop until I confirm that I can sign in on the live site.

**Phase 3: Semesters and students.** Ask me for the Drive link first. Build semesters, teachers, student upload, settings, and the home page. Guide me to upload the logo and banner in Settings.

**Phase 4: Google Drive.** Connection, folders, direct upload, checks, viewing files. Guide me through the test.

**Phase 5: Registration.** Course code, searchable dropdown, form, ID card upload, limits.

**Phase 6: Approval and teams.** Approval screen, conflicts, locking, Teams table, team page, change requests, undo.

**Phase 7: Company email and printed forms.** Gmail connection, templates, preview, reminders, forms, rubric.

**Phase 8: Leader page and uploads.** Progress, uploads, accept and return, late files.

**Phase 9: Other features.** Everything left in section 10.

**Phase 10: Full review.** Re-read the **whole** codebase as a strict reviewer who didn't write it. Check it against `docs/SPEC.md` line by line. Look for bugs, missing rules, race conditions, dead code, weak error handling and every item in section 13. Write `docs/REVIEW.md` with each finding, its severity and location. Fix everything, add a test for each real bug, then review the fixes again.

**Phase 11: User scenario tests.** Automate and run every scenario in section 14. Fix what fails and run the full set again until all pass. Give me a list of what you could only test with fake Google services, and guide me through checking those on the live site.

**Phase 12: Optimization.** Measure first, then improve, then measure again and show me both numbers. Cover database queries and indexes, repeated queries, page size, images, fonts, caching and slow first loads. Target a Lighthouse mobile score of 90 or more on the home, registration and leader pages. Run all tests again afterwards. Don't make the code harder to read for tiny gains.

**Phase 13: Handover.** Write `docs/ADMIN_GUIDE.md` (simple steps for teachers: start a semester, approve, email, print, close) and `docs/SETUP_GUIDE.md` (deploying from zero, recovery, restoring a backup). Remove sample data and confirm that the app is ready for real students.

## 13. Security requirements

- Check permission on the **server** for every page, action, API route and file. Never rely on hidden buttons.
- A leader must never reach another team's data by changing an ID in the address. A teacher must never reach an unassigned semester.
- Use random public IDs in addresses, not counting numbers.
- Validate all input with Zod. Use only parameterized queries.
- Protect against CSRF, XSS, open redirects and header injection in emails.
- Prevent formula injection in exported spreadsheets.
- Rate limit the course code, student search, registration and uploads, using the database.
- Set security headers, including a Content Security Policy. Use secure, HTTP-only cookies.
- Check the real file type, not only its extension. Serve user files with safe headers.
- Never put secrets, tokens, ID card addresses or phone numbers in logs, error messages, the browser or Git.
- Check access from the database on each request, so that removing a teacher works immediately.
- Any login shortcut for tests must be impossible in a production build. Add a test that proves it.
- Run a dependency audit and fix serious issues.

- Scan the full Git history for secrets and real data in Phase 10.

## 14. Scenarios to test

**Normal use**

1. New deployment, wizard from start to finish, wizard closes afterwards.
2. Super admin creates a semester, uploads 60 students, adds a teacher and opens registration.
3. Leader registers a team of 4. Admin approves, emails the company, confirms, prints forms, marks them collected, accepts the uploads and completes the team.
4. A solo student does the same.
5. Rejected registration is corrected, resubmitted and approved.
6. Company declines, and the team continues with a new company.
7. A left-out student is added to an approved team by request.
8. A file is returned with a comment, replaced and accepted. Another arrives late.
9. A new semester starts, and the old one becomes read-only.

**Misuse and errors**

10. A stranger signs in without the course code and sees no student data.
11. Six wrong course codes in a row.
12. Two pending teams claim the same student. Both are approved **at the same moment**, and only one succeeds.
13. A leader opens another team's page, file and API address.
14. A teacher opens a semester that isn't theirs. A removed teacher uses an old session.
15. A renamed `.exe`, a file over 10 MB, and a cancelled upload.
16. Student names with Bangla text, apostrophes and very long text. A spreadsheet with duplicates and missing columns.
17. A double click on Approve and on Send email causes one action only.
18. Drive or Gmail is disconnected, full or slow. The app explains it and loses no data.
19. Registration closes while a leader is filling in the form.
20. All leader pages at 360 px, and all pages by keyboard only.

## 15. Definition of done

- Every rule in this file works, or is listed as not done with a reason.
- Type check, lint, unit tests and browser tests all pass.
- No known serious bug or security problem remains.
- The repo contains no real data, and a fresh deployment starts empty.
- I can run a full semester without opening Vercel, Neon or the code.

**Start with Phase 0 now, then stop and wait for me.**
