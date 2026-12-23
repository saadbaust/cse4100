# Plan

## 1. Tools

| Need | Choice |
|---|---|
| App | Next.js 16, React 19, TypeScript 6 (strict) |
| Style | Tailwind CSS 4, Geist font |
| Database | Neon PostgreSQL, Drizzle ORM, `pg` driver |
| Login | Auth.js (`next-auth` 4) with Google |
| Google Drive and Gmail | Google's REST API |
| Input checks | Zod 4 |
| Tests | Vitest, Playwright, a real local PostgreSQL, fake Google services |

## 2. Database tables

Every table uses random IDs, so addresses can't be guessed. Times are stored in UTC.

### App and Google

| Table | Holds | Important rules |
|---|---|---|
| `app_settings` | App title, department name, logo, banner, session secret, setup lock, recovery code hash | One row only |
| `google_credentials` | Client ID and encrypted Client Secret | One row only |
| `google_connections` | Drive and company email accounts, encrypted refresh token, last error | One row per purpose |
| `assets` | Logo and banner images | Resized before saving |

### People

| Table | Holds | Important rules |
|---|---|---|
| `users` | Google account, name, blocked or not | Email is unique |
| `staff` | Super admin or teacher, designation, phone, show phone or not | The last super admin can't be removed |
| `semester_teachers` | Which teacher has which semester | One row per pair |

### Semesters and students

| Table | Holds | Important rules |
|---|---|---|
| `semesters` | Name, course code (never on public pages), dates, manual switch, deadlines, limits, Drive folder, next group number | Archived means read-only |
| `important_dates` | Dates shown on the home page | |
| `students` | Student ID, name, section | Unique by semester and student ID |
| `course_access` | Which account entered the correct code | One row per account and semester |
| `email_templates` | Changed email texts | One per semester and kind; copied to a new semester |
| `form_files` | Word files for the letter, the mark sheet and the rubrics | One per semester and kind; copied to a new semester |

### Teams and companies

| Table | Holds | Important rules |
|---|---|---|
| `companies` | Name, website, address of companies from approved teams | Shared by all semesters |
| `teams` | Group number, leader, phone, "can take more members", decision, submission email, time and IP, reason of a rejection | Group number is unique in a semester; one active registration per account and semester |
| `team_members` | Students named in a registration | Pending teams may overlap |
| `student_locks` | Students in **approved** teams | **Unique by semester and student.** This stops two approvals from taking the same student |
| `team_placements` | Copy of the company details, contact person, type of work, dates, and the steps with this company: emailed, confirmed, documents ready, collected, declined | Old companies stay as history; one active per team; the steps must be in order |
| `team_notes` | Private admin notes | Never sent to the leader |
| `change_requests` | Requested member or company changes | Applied only when approved |
| `presentations` | Date, time and room | One per team |

### Files and email

| Table | Holds | Important rules |
|---|---|---|
| `files` | Drive file ID, type, size, team, student, state (uploading, submitted, accepted, returned, replaced), comment, late or not | ID cards are visible only to that semester's admins |
| `emails` | Receivers, subject, text, state, problem | Every try is kept |
| `email_claims` | What an email is for | Unique, so a double click sends one email |
| `email_teams` | Teams covered by an email | Allows one combined email |
| `notices` | Title, text, sample files | |

### Safety

| Table | Holds | Important rules |
|---|---|---|
| `activity_log` | Who did what and when | Never edited; no phone numbers or secrets |
| `rate_limits` | Tries for course code, search, registration and uploads | Kept in the database, so it works across servers |
| `job_runs` | Daily job results | One run per day |

## 3. Pages

### Public

| Address | Page |
|---|---|
| `/` | Home and login |
| `/setup` | Setup wizard, closed after setup |
| `/continue` | Sends each person to their own part after sign-in |
| `/sign-in-problem` | Explains why sign-in failed |
| `/recover` | Recovery page, works only when the Google values can't be read |

Without a database, every address shows the "connect Neon" page.

### Team leader

| Address | Page |
|---|---|
| `/register` | Course code, then the registration form |
| `/team` | What to do now, all steps, notices, presentation |
| `/team/uploads` | Upload photos and documents |
| `/team/requests` | Ask to change members or company |

These addresses contain no team ID. The server finds the team from the login.

### Admin

| Address | Page |
|---|---|
| `/admin` | Choose a semester |
| `/admin/s/[semester]/teams` | Summary, search, filters, table, copy for CR |
| `/admin/s/[semester]/teams/[team]` | Approval, details, files, notes, history |
| `/admin/s/[semester]/teams/[team]/email` | Company email preview and send |
| `/admin/s/[semester]/students` | Student list and upload |
| `/admin/s/[semester]/companies` | Companies and their history, shared by all semesters |
| `/admin/s/[semester]/presentations` | Schedule |
| `/admin/s/[semester]/notices` | Notices |
| `/admin/s/[semester]/settings` | Dates, course code, files, ID card deletion |
| `/admin/s/[semester]/settings/emails` | Email texts |
| `/admin/s/[semester]/settings/forms` | Printed forms and the space for the letterhead |
| `/admin/settings` | App details, people, semesters, Google accounts (super admin) |
| `/admin/activity` | Activity log |

### Print, without footer

| Address | Page |
|---|---|
| `/print/s/[semester]/list` | Teams and companies |

### API

| Address | Purpose |
|---|---|
| `/api/auth/*` | Google login |
| `/api/google/callback` | Connect Drive and email |
| `/api/students/search` | Searchable dropdown |
| `/api/forms/[semester]/[kind]` | Finished Word files to print |
| `/api/files/[file]` | View a file after a permission check |
| `/api/assets/[asset]` | Logo and banner |
| `/api/jobs/daily` | Daily job, at most once a day |

## 4. Folder structure

```
.github/workflows/   checks: types, lint, tests, secrets, forbidden files
docs/                specification, plan, decisions, progress, guides
drizzle/             migrations (structure only)
public/placeholder/  neutral placeholder images
scripts/             migration runner, repository checks
                     (tables are added phase by phase, when they are first used)
src/
  app/               pages and API routes from section 3
  components/        shared buttons, fields, cards, layouts
  lib/               helpers with no database access: dates, names, validation
  server/
    db/              tables and connection
    auth/            login, sessions, permission checks
    crypto/          encryption, recovery code
    google/          Drive and Gmail
    services/        rules for semesters, students, teams, files, email, jobs
tests/
  unit/  integration/  e2e/  support/
```

## 5. How the risky parts work

**Two approvals at the same moment.** Approval runs in one transaction. It locks the semester row, takes the next group number and adds each student to `student_locks`. If a student is already there, the database refuses and nothing from that approval is saved. The Drive folder is created afterwards and can be retried, so a Drive failure never loses an approval.

**Uploads.** The server checks permission and limits, then asks Google for a one-time upload address. The browser sends the file straight to Drive. The server then checks the real type, size and folder, and deletes anything invalid. The daily job removes unfinished uploads.

**Sending once.** Before an email is sent, its purpose is saved as a unique claim, such as "first email to this company". A second click finds the claim and does nothing. If Gmail doesn't answer clearly, a teacher has to look in the Sent folder, and the app does not send it again.

**Permissions.** Every server function starts by loading the person's current role from the database. Someone else's team, file or semester returns "not found", so the app doesn't reveal that it exists.

**First sign-in during setup.** The browser that saves the Google values gets a private cookie, and only a sign-in from that browser can become super admin. On another device, entering the same Client Secret continues the setup. Until the Google values are saved, anyone can start the wizard, so the owner should do step 2 soon after deploying.
