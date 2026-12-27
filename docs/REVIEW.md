# Review

24 Dec 2026. It covers the whole code and the Git history, up to the uploads after the visit. The review was done by the same assistant that wrote the code, so it does not replace a check by another person.

## Found and fixed

| Problem | What it could cause |
|---|---|
| Groups made by a teacher counted as registrations | Registration paused for students without a reason |
| Two people saving one semester at the same moment | An error page for one of them |
| A photo from an unfinished registration stayed in Drive | A personal photo without a purpose |
| Drive could not delete an old photo | The next upload failed |
| A small Excel file that unpacks to a huge one | The server could stop |
| The setup form still called Google after the setup | Strangers could make the server send requests |
| A name of 120 letters without a space | Pages wider than a phone |
| The footer moved while a page was loading | A tap could miss its target |
| Phones got a library that only the server needs | Slower pages |

Found while the uploads were built, before they went live: a double click could have deleted a new file, and one kind of upload could have been finished as another to avoid the limit of 5 photos.

## Second check on 26 Dec 2026

It covers everything that was built after the first review: companies, Excel export, changed decisions about teams, and backup and restore.

| Found | Result |
|---|---|
| A semester was made while the restore page was open in another window | The page did not save the current database first, and the server did not notice. Now the server refuses, and nothing is changed |
| The warning promised a copy of the current database also in an empty app | The sentence appears only when a copy is made |

Without a finding: types, code style, `npm audit`, the scan of the Git history for secrets, all tests, and the answers of the live site to a visitor who is not signed in.

## Third check and speed on 27 Dec 2026

The services, the tables and the main pages were read again. No bug was found in the code that was live. Every teacher page was measured with 8 invented semesters of 300 students, 80 teams and 350 files each, on a computer that plays a phone with a processor four times slower.

| Page or task | Before | After | How |
|---|---|---|---|
| Students, time to open | 1.5 s | 0.7 s | The list of all groups is filled in only when somebody touches the field |
| Students, elements on the page | 23,800 | 7,600 | The same |
| Students, size before packing | 2,386 kB | 1,267 kB | The same, and one command for all rows |
| Emails, size before packing | 555 kB | 250 kB | The finished email is drawn only when it is opened |
| Dashboard, Teams, Emails, registration form | One question to the database was asked twice | Asked once | |
| Download all files | One file after the other | Three at once, packed in the same order | |

The pages of the students were fast already (0.3 s), so they were left as they are.

## Security requirements (section 13 of the specification)

| Requirement | How it is checked |
|---|---|
| Permission on the server for every page, action, address and file | A test reads the code and fails when a check is missing. Other tests copy a teacher's request and send it as a leader and as a stranger |
| No access to another team or another semester | Tests with other accounts, for pages, files and actions |
| Rights are read from the database each time | A removed teacher is refused with a page that is still open |
| Input checked with Zod, only safe queries | Read in the code. No text from a person becomes part of a query |
| Real file type, size and folder | Tests with a program renamed to an image, a Word file renamed to a presentation, a presentation with macros, and files that are too large |
| Drive files never public | A test fails when the code could share a file |
| Secrets encrypted, recovery code only as a hash | Tests, also with a changed password |
| No secrets or personal data in logs | Read in the code. Failed queries hide their values |
| Limits for codes, search, registration and uploads | Tests, also with many tries at once |
| Security headers | Checked on the live site |
| No login shortcut | A test lists every setting that the code reads |
| Dependencies | `npm audit` finds nothing. It runs with every change |
| Git history | Scanned for secrets. No list, form, picture or database was ever committed |

## Scenarios (section 14 of the specification)

All run by automatic tests with invented data and a copy of Google's services.

| No. | Result |
|---|---|
| 1, 2 | Passed |
| 3, 4 | Passed without a break, for a team of four and for one student (`journey.spec.ts`). "Accept the uploads" and "complete" were left out by the owner |
| 5, 6, 7 | Passed |
| 8 | Changed by the owner: the leader replaces a file, and nobody returns it. Files are not marked "Late" |
| 9 to 14 | Passed |
| 15 | Passed. The limits are 10, 20 and 50 MB |
| 16, 17 | Passed. The app can't send an email, so the double click was tested on "mark as emailed" |
| 18 | Passed for Drive. The app does not use Gmail |
| 19 | Passed |
| 20 | Passed at 360 px on the pages of the leader, with automatic checks for accessibility. Sign-in and registration were done with the keyboard only. The other pages were not walked through by keyboard |

## Speed on a phone

Lighthouse, on a computer that plays a slow phone. The target is 90.

| Page | Before | After |
|---|---|---|
| Home | 97 | 99 |
| Leader's page | 94 | 97 |
| Teams | 96 | 97 |
| Students | 97 | 99 |
| Emails | 94 | 95 |

## Not checked

- The real Google Drive with large files.
- The draft in the real Gmail. The address that opens it is not an official promise of Google. If it ever stops working, **Copy** and the email app still work.
- Word files in Microsoft Word, and printing on the pad.
- Real phones, and screen readers with a person.
- Many hundred people at the same moment.

## Known limits

- Backups are made only when an admin presses the button.
- A leader can upload before the visit is over. The app does not check the date.
- The photo of an ID card stays until the team or the semester is deleted.
