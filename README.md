# Industrial Attachment App

A web app that tracks a university industrial attachment (industrial training) course from start to end. Students register as teams, teachers approve them and contact the companies, the app fills in the printed forms, and the teams hand in their files. It is a tracking system: it gives no marks.

This file explains the whole project in one place. The repository holds **code only, no real data**: a new installation starts empty, and everything is entered through the app.

**Contents**

1. [The project in one minute](#1-the-project-in-one-minute)
2. [How a semester runs](#2-how-a-semester-runs)
3. [Who can do what](#3-who-can-do-what)
4. [Google login](#4-google-login)
5. [Google Drive](#5-google-drive)
6. [Gmail and emails](#6-gmail-and-emails)
7. [Backup and restore](#7-backup-and-restore)
8. [Printed forms](#8-printed-forms)
9. [Student list and Excel](#9-student-list-and-excel)
10. [Companies](#10-companies)
11. [Database](#11-database)
12. [Security and privacy](#12-security-and-privacy)
13. [Tools and code](#13-tools-and-code)
14. [Hosting, updates and tests](#14-hosting-updates-and-tests)
15. [How the project was built](#15-how-the-project-was-built)
16. [Where to change something](#16-where-to-change-something)
17. [Limits, and what is not built](#17-limits-and-what-is-not-built)
18. [Other documents](#18-other-documents)

## 1. The project in one minute

| Part | What is used |
|---|---|
| Website | Next.js and React, written in TypeScript |
| Hosting | Vercel. Every change on the branch `main` goes live by itself |
| Database | PostgreSQL at Neon. It holds everything except the files of the teams |
| Files of the teams | The Google Drive of one connected Google account |
| Login | Google accounts only. The app has no passwords |
| Email | The app opens a finished draft in the teacher's own Gmail. It never sends anything itself |
| Backup | Download the database and all files as zip files, and restore them in any installation |
| Forms | Three Word files in the folder [`forms/`](forms) |

```mermaid
flowchart LR
  person["Student leader<br/>or teacher<br/>(browser)"]
  app["The app<br/>(Next.js on Vercel)"]
  db[("Database<br/>(PostgreSQL, Neon)")]
  login["Google login"]
  drive["Google Drive"]
  gmail["Teacher's own Gmail"]
  person <--> app
  app <--> db
  app <--> login
  app <--> drive
  person -- "uploads go straight to Drive" --> drive
  person -- "opens a draft" --> gmail
```

## 2. How a semester runs

```mermaid
flowchart TD
  A["Admin creates the semester,<br/>assigns teachers, uploads the student list"] --> B["Leader signs in with Google<br/>and enters the course code"]
  B --> C["Leader registers the team:<br/>members, company, dates, photo of the ID card"]
  C --> D{"Teacher checks"}
  D -- "reject, with a reason" --> C
  D -- "approve" --> E["Team gets a group number<br/>and a folder in Google Drive"]
  E --> F["Teacher emails the company"]
  F --> G{"Answer of the company"}
  G -- "declined" --> H["Leader enters a new company,<br/>and the teacher approves it"]
  H --> F
  G -- "confirmed" --> I["Forms are printed and signed.<br/>The team collects them"]
  I --> J["Attachment at the company"]
  J --> K["Leader uploads photos,<br/>signed marking and presentation"]
  K --> L["Admin makes a backup<br/>and locks the semester"]
```

**Registration.** Only the leader registers, once for the whole team. A search field finds the members in the uploaded student list. The form asks for:

- the leader's phone number and the members, up to 20 besides the leader
- the company, its contact person, the kind of work and the dates
- a photo of the leader's ID card, and whether the team can take more members

Registration opens and closes by date or by a manual switch. It stays closed until Google Drive is connected, because the photos need a place.

**Approval.** The teacher compares the ID card with the form and ticks two boxes. The team then gets the next group number. If two teams name the same student, the app shows a conflict, and the database makes sure that only one of them can be approved. A rejected leader sees the reason, corrects the form and sends it again. A teacher can also approve a rejected team, or change it back to pending.

**Steps with the company.** The status is worked out from the finished steps: emailed, confirmed or declined, documents ready, collected. Steps can't be skipped, and the last one can be taken back. A team without an answer after 5 days is highlighted.

**After the visit.** The leader uploads these files. A tick or a warning sign shows what is missing.

| File | Type | Limit |
|---|---|---|
| Group photos: 3 to 5 are asked for, one is enough | JPG, PNG | 10 MB each |
| Signed marking, one file for the team | PDF | 20 MB |
| Presentation | PPTX, PDF | 50 MB |

**Changes later.** A leader asks for other members or another company, and a teacher agrees or refuses. Teachers can also change a group directly.

**Lock.** Nobody can change anything in a locked semester, but everything can still be read. Only an admin can unlock it. A semester can be deleted only when it is locked and its name is typed.

## 3. Who can do what

| Role | Rights |
|---|---|
| **Super admin** | Everything. Only a super admin can choose other super admins, download the full backup and restore it. Can also view the app as an admin or a teacher |
| **Admin** | Semesters, people, app details, Google Drive, printed forms, the Excel backup, and everything a teacher can do in all semesters |
| **Course teacher** | Teams, students, companies and emails, only in the semesters assigned to them |
| **Team leader** | Registers, sees the own team, asks for changes, uploads the files |

The first person who signs in during the setup becomes the super admin. The other members of a team don't need to sign in.

The rights are read from the database on **every request**, so removing a teacher works at once.

## 4. Google login

- Everybody signs in with a Google account. A personal Gmail account and a university account both work.
- The app asks Google only for the name, the email address and the Google account ID (`openid email profile`).
- It uses Auth.js (the package `next-auth`, version 4). The login lasts 14 days in a secure cookie. The cookie holds only an internal ID, never a role.
- Google has to confirm the email address. If a saved email arrives with a different Google account, it is refused.

**Where the Google values are kept.** The Client ID and the Client Secret come from a project in Google Cloud. They are typed into the setup page (`/setup`), not into Vercel. The Client Secret is stored encrypted in the database.

**What must be set in Google Cloud.** The setup page explains every step and shows the addresses to copy.

| Setting | Value |
|---|---|
| Audience | External, and **In production**. In "Testing", most people can't sign in, and Drive disconnects after 7 days |
| API | Google Drive API, enabled |
| Client type | Web application |
| Redirect address 1, for the login | `https://<website>/api/auth/callback/google` |
| Redirect address 2, for Drive | `https://<website>/api/google/callback` |

**Recovery code.** The setup shows it once. The encryption key is made from the user name and password of the database. If that password changes, the Google values can't be read any more. The page `/recover` then takes the recovery code and the Google values, and the login works again. After that, connect Google Drive again.

Code: `src/server/auth/`, `src/server/services/setup.ts`, `accounts.ts`, `google-login.ts`

## 5. Google Drive

An admin connects **one** Google account under **Admin settings**, **Google Drive**. All files of all teams are stored there.

- The app has the permission `drive.file`. It sees **only the files that it made itself**, never the other files in that Drive.
- No file is ever shared or public. The app checks the rights first and then passes the file on.
- ID cards can be seen only by the teachers of that semester and by admins.

The app makes and names all folders and files:

```
<course code> - <semester>/
  _Pending/                      photos of ID cards that wait for approval
  Group 01 - <company>/
    ID Card/
    Photos/                      Group 01 - Photo 1.jpg, ...
    Documents/                   Group 01 - Signed marking.pdf, Group 01 - Presentation.pptx
<app title> Backups/             Excel backups
```

Don't rename or move these folders by hand.

**How an upload works**

1. The app checks the permission, the kind of file and the size.
2. It reserves the file ID and asks Google for a one-time upload address.
3. The browser sends the file straight to Google. This is why large files work although Vercel takes only 4.5 MB per request.
4. The app checks what arrived: folder, size and real content. A wrong file is deleted.

ID card photos of rejected teams are deleted. So are uploads that were never finished, a day later, when somebody starts a new upload. If Drive stops working, no approval is lost: the folder can be made later with a button.

Code: `src/server/google/drive.ts`, `src/server/services/google-connections.ts`, `drive-folders.ts`, `files.ts`, `team-files.ts`

## 6. Gmail and emails

**The app never sends an email, and it has no permission for Gmail.** This was the owner's decision: a person must see every email before it goes out.

1. The teacher writes one text for the semester. Words such as `{{company}}`, `{{students}}` and `{{start}}` are filled in for each group.
2. For each group, the app shows the finished email.
3. **Open in Gmail** opens it as a draft in the teacher's own Gmail. On a phone, it can open in the email app.
4. The teacher presses **Send** in Gmail.
5. Back in the app, the teacher marks the group as emailed.

**One email for several groups.** When several groups go to the same company, the teacher ticks them in **Emails** and writes one email. Each group stands in it with its own dates and students. One press marks all of them as emailed. Only groups of one company can be ticked together. The forms, the answer of the company and the later steps stay separate for each group.

Students get no emails either. They see the decision when they sign in. For the class group chat, the dashboard has **Copy for CR**: ready messages about students without a team, waiting and rejected teams, and missing files. They hold no phone numbers.

Code: `src/lib/company-email.ts`, `src/server/services/company-email.ts`, `steps.ts`, `cr-lists.ts`, `src/app/admin/s/[semester]/emails/`

## 7. Backup and restore

Nothing is backed up by itself. Everything is under **Admin settings**, **Backup**.

| Button | What it makes | Who |
|---|---|---|
| **Download the database** | A zip with all data: semesters, students, teams, companies, settings, history, logo and banner | Super admin |
| **Download all files** | Zip files with all files of the teams from Google Drive, in their folders. A new zip starts after 400 MB | Super admin |
| **Restore the database** | Replaces everything in the app with a backup | Super admin |
| **Restore the files** | Puts back the files that are missing in the connected Google Drive | Super admin |
| **Back up now** | One Excel file of a semester, saved in Google Drive. It is for reading and can't be restored | Admin |

The zip files are named after the project and the day, without spaces and underscores:

- `Industrial-Training-Database-2027-01-05.zip`
- `Industrial-Training-Files-2027-01-05.zip`, or `…-Part-1.zip`, `…-Part-2.zip` for a large Drive
- `Industrial-Training-Before-Restore-2027-01-05.zip`, the copy that is made before a restore

**Keep them private:** they hold real names, phone numbers and ID cards.

**In the zip of the database**

- `database.json`: used by the restore button
- `database.sql`: the same data for common PostgreSQL tools
- `READ ME.txt`: how to use both

The Google Client Secret, the permission for Drive and the login keys are **not** in the zip.

**What happens in a restore of the database**

1. A red warning shows what is in the app now and what is in the backup.
2. The button can be pressed after 10 seconds.
3. If the app has a semester, the browser first downloads the current database, so a mistake can be repaired.
4. Everything is replaced, also locked semesters. If anything goes wrong, nothing is changed.
5. Everyone is signed out on every device.

The app keeps its own Google login, Drive connection and recovery code. The person who restores must be a super admin in the backup too.

**Move to another hosting**

1. Download the database and all files in the old app.
2. Put this code on the new hosting, with an empty database.
3. Do the setup with the same Google account. It shows the two new redirect addresses for Google Cloud. Then connect Google Drive.
4. Restore the database, sign in again, and restore the files.
5. Close the old website. Two apps must not use the same Google Drive at the same time.

Code: `src/server/services/export.ts`, `restore.ts`, `backup.ts`, `src/lib/zip-files.ts`, `read-zip.ts`, `src/app/admin/(manage)/backup/`

## 8. Printed forms

| Form | File in `forms/` | Made for |
|---|---|---|
| Application letter | `1-Application-Letter.docx` | Each team |
| Mark sheet | `2-Mark-Sheet.docx` | Each student |
| Rubrics page | `3-Rubrics-Page.docx` | The same for everyone |

- The Word files hold words such as `{{student}}`, and the app replaces them.
- A download is Word or PDF, for one group or for all approved groups in one file. Google Drive makes the PDF.
- The letter is signed by a course teacher, chosen for each semester, and the Head, entered once under **App details**.
- To change a form, replace its file in `forms/`. There is no upload in the app. The change is live after the next deployment, also for older semesters.

Code: `src/lib/forms.ts` (the allowed words), `src/server/services/forms.ts`, `src/server/docx.ts`

## 9. Student list and Excel

- **Upload:** a teacher uploads the class list as an Excel file (`.xlsx`). The app saves only the student ID, the name and the section. It shows new students and changes first, and it never removes anybody.
- **Groups:** a teacher can move a student to another group, take a student out, or make a new group in the student list.
- **Download Excel:** one file with two sheets, sorted by student and by group, without phone numbers and emails.

Code: `src/lib/student-list.ts`, `src/server/services/students.ts`, `spreadsheet.ts`, `student-export.ts`, `src/server/xlsx.ts`

## 10. Companies

Each semester has a list of the companies that its teams have entered.

- **Merge:** several spellings become one company, and all its groups get the same details.
- **Main company:** leaders can choose it in the form and don't type its details.
- **Typed details are never replaced.** Somebody who types the company gets a row of their own, also when a main company has the same name. A teacher compares the rows and merges them. After a rejection, the leader can correct every field.
- **Full:** leaders see it in a red box, and the app refuses it, also in another spelling. Teams that are already there stay.
- **Edit** changes a company for all its groups. **Delete** works only for a company without a group.

Code: `src/server/services/semester-companies.ts`, `src/lib/company-name.ts`

## 11. Database

The tables are defined in [`src/server/db/schema.ts`](src/server/db/schema.ts).

| Group | Tables |
|---|---|
| App and Google | `app_settings`, `assets` (logo and banner), `google_credentials`, `google_connections`, `drive_folders` |
| People | `users`, `staff`, `semester_teachers` |
| Semester | `semesters`, `important_dates`, `students`, `course_access` |
| Teams | `teams`, `team_members`, `student_locks`, `team_placements` (company and steps of a team), `team_notes`, `change_requests` |
| Companies | `companies` (verified ones), `full_companies` (main and full ones of a semester) |
| Files | `files`. The content is in Drive, and only the details are here. `form_files` is not used any more |
| Safety | `activity_log` (who did what and when), `rate_limits` |

- **Migrations** in [`drizzle/`](drizzle) change the structure. They run after each successful build. A migration that has reached `main` is never edited; a new one is added.
- **Rules that must never break** are in the database itself. For example, `student_locks` allows each student in only one approved team.
- **Times** are stored in UTC and shown in the time of Dhaka.

## 12. Security and privacy

- Every page, action and file checks the permission on the server. A signed-in person without the right sees "not found".
- A leader can open only the own team. A teacher can open only assigned semesters.
- All input is checked with Zod, and no text from a person becomes part of a database command.
- Secrets are encrypted with AES-256-GCM. The recovery code is stored only as a hash.
- Security headers and a strict Content Security Policy are sent with every page.
- The app counts tries in the database:

| What | Limit |
|---|---|
| Wrong course codes in a row | 5, then a wait of 30 minutes |
| Searches for a student | 120 in 10 minutes |
| Sending the registration form | 20 in an hour |
| Uploads | 60 in an hour |
| New teams in a semester | 100 in an hour, can be changed. Registration then pauses until an admin resumes it |

**This repository is public.** Never put real names, IDs, phone numbers, emails, lists, logos, backups or passwords into it. Deleting such a file later does not remove it from the history. A check stops forbidden file types and secrets, but it can't recognise a name in a text.

## 13. Tools and code

| Need | Choice |
|---|---|
| App | Next.js 16, React 19, TypeScript 6 (strict) |
| Style | Tailwind CSS 4, Geist font |
| Database | PostgreSQL, Drizzle ORM, `pg` |
| Login | `next-auth` 4 |
| Checking input | Zod 4 |
| Reading Excel lists | `read-excel-file` |
| Zip, Word and Excel files | `fflate`, with own code for the content |
| Logo and banner | `sharp` |
| Tests | Vitest, Playwright, axe (accessibility) |

```
.github/workflows/   automatic checks for every change
docs/                specification, decisions, guides
drizzle/             database migrations
forms/               the three empty Word forms
public/placeholder/  neutral pictures
scripts/             runs the migrations, looks for forbidden files
src/
  app/               pages and addresses
    (site)/          home, setup, recover, register, team
    admin/           (manage) = admin settings, s/[semester] = one semester
    api/             login, files, forms, downloads
  components/        shared parts of the pages
  lib/               helpers without database access
  server/
    auth/            login and permission checks
    crypto/          encryption and recovery code
    db/              tables, connection, migrations
    google/          Google Drive
    services/        all rules of the app. Only this layer uses the database
  proxy.ts           security headers, main address, "no database" page
tests/               unit, integration, e2e (browser), support
```

A click takes this way: **page** → **action** (checks the person) → **service** (checks the rules, saves in one transaction, writes the activity log) → **database** → the page shows the new state.

The design (colours, sizes, lists) follows the owner's "Course Choice" app. The values are in `src/app/globals.css`, and the parts are in `src/components/ui.tsx` and `sheet.tsx`.

## 14. Hosting, updates and tests

**Install.** Import the repository in Vercel, connect a Neon database in the **Storage** tab, redeploy, and open `/setup`. The steps are in the [setup guide](docs/SETUP-GUIDE.md). No variable is typed by hand: Neon adds the only one that the app needs, `DATABASE_URL`.

**Update.**

1. A change is made on its own branch and opened as a pull request.
2. GitHub runs the checks: types, code style, known security problems in packages, secrets and forbidden files, and all tests.
3. After the merge into `main`, Vercel builds the app, runs new migrations and puts it live.

Preview deployments of Vercel never touch the database.

**Another hosting** needs Node.js 24, PostgreSQL and HTTPS. Set `DATABASE_URL` (it must contain a password), then run:

```
npm ci
npm run build         # also runs the migrations
npm start
```

A web server in front of the app must pass on the headers `X-Forwarded-Host` and `X-Forwarded-Proto`, and must set `X-Forwarded-For` itself. Another hosting has not been tried yet.

**Development and tests** need Node.js 24 and PostgreSQL. Tests create invented data in their own databases on `postgres://postgres:postgres@127.0.0.1:5432`, and use a copy of Google's services. Set `TEST_DATABASE_SERVER` to use another server.

```
npm ci
npm test              # unit and integration tests
npm run typecheck
npm run lint
npm run build
npm run test:e2e      # browser tests, needs a build
npm run check:repo    # looks for forbidden files
```

## 15. How the project was built

The owner, a course teacher, wrote the specification, chose every feature and tested the live site. Claude Code, an AI coding assistant, wrote the code, the tests and the documents. The work went in small steps, each as a pull request.

| Date (2026) | What was built |
|---|---|
| 23 Dec | Specification and plan, app skeleton, setup page, Google login, semesters, student lists, Google Drive, registration, approval, steps with companies, printed forms, admin role, Excel backup |
| 24 Dec | Uploads after the visit, email drafts, company lists, messages for the class, forms from GitHub, short addresses, lock, new design, Excel export of students, main and full companies, review of security and speed |
| 26 Dec | Download and restore of the database and all files, sign-out after a restore, this README, second full check |
| 27 Dec | One email for several groups of a company, third check, faster lists and faster download of all files, typed company details are kept |

**Choices that shaped the app**

| Choice | Why |
|---|---|
| Files in Google Drive, not in the database | Free space, and teachers can open the folders themselves |
| Google values are typed in the app, not in Vercel | The app can be installed without technical settings |
| No automatic emails | The owner wants to see every email first |
| No marks | The app only tracks |
| The status comes from the finished steps | The status and the history can't disagree |
| The browser makes the zip of all files | A server on the free plan may work for only a minute |
| Everything about a department is entered in the app | Another department can use the same code |

All agreements, with their reasons, are numbered in [docs/DECISIONS.md](docs/DECISIONS.md).

## 16. Where to change something

| To change | Look at |
|---|---|
| Title, department, logo, banner, Head | In the app: **Admin settings**, **App details** |
| Dates, course code, limit per hour, teachers | In the app: **Admin settings**, **Semesters** |
| Text of the email to companies | In the app: the semester, **Emails** |
| A printed form | `forms/` |
| Which files a team hands in, and their limits | `src/lib/team-files.ts` |
| Fields of the registration form | `src/lib/registration.ts`, `src/app/(site)/register/`, `src/components/placement-fields.tsx` |
| Steps with a company, and the 5 days | `src/lib/progress.ts`, `src/server/services/steps.ts` |
| Rules for approving and rejecting | `src/server/services/teams.ts` |
| Colours and sizes | `src/app/globals.css`, `src/components/ui.tsx` |
| Tables | `src/server/db/schema.ts`, then `npm run db:generate` |
| Backup and restore | `src/server/services/export.ts`, `restore.ts` |

Before a change, read [CLAUDE.md](CLAUDE.md). It has the rules of this project, for people and for AI assistants. If a migration renames or removes a column, `restore.ts` must learn the old name, or older backups can't be restored.

**When something is broken**

| Problem | What to do |
|---|---|
| Sign-in says that it needs a repair | The database password changed. Open `/recover` with the recovery code |
| Google Drive is not connected | **Admin settings**, **Google Drive**, **Connect**, with the same account |
| Registration does not open | Check the dates, the switch and Google Drive |
| Registration is paused | Too many teams in an hour. Check that they are real. An admin resumes it |
| The website shows a page about a missing database | The variable `DATABASE_URL` is missing. Connect Neon in Vercel again and redeploy |

## 17. Limits, and what is not built

- Backups are made only when somebody presses the button.
- Google Drive space is shared by all semesters.
- The restore page takes a database of up to about 4 MB after compression. Larger ones need `database.sql`.
- Not tried yet: another hosting, and a backup of a very large Google Drive.
- Not built: presentation schedule, notices, a page for the activity log, and one button to delete all ID card photos after a semester. The list is in [docs/TODO.md](docs/TODO.md).

## 18. Other documents

| Document | For |
|---|---|
| [Teacher guide](docs/TEACHER-GUIDE.md) | Course teachers: daily work |
| [Setup guide](docs/SETUP-GUIDE.md) | Admins: install, start and end a semester, move, repair |
| [Specification](docs/SPEC.md) | The first full plan. Later decisions replace parts of it |
| [Decisions](docs/DECISIONS.md) | Every later agreement. It wins where it differs from the specification |
| [Plan](docs/PLAN.md) | All tables, pages and folders in detail |
| [Review](docs/REVIEW.md) | Checks of security, bugs and speed |
| [Progress](docs/PROGRESS.md) and [to do](docs/TODO.md) | What is done, and what is left |
