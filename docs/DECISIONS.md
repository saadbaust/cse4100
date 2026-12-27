# Decisions

Later agreements and small choices. Where this file and `SPEC.md` differ, this file wins.

## Agreed with the owner

| # | Decision | Why |
|---|---|---|
| 1 | The repository is **public** (the spec said private). | On Vercel's free plan, a private repo deploys only commits written by the account owner, which could block this project. |
| 2 | The owner imports the repo into Vercel by hand, once. Work arrives by pull request, and merging to `main` deploys. | Owner's choice. |
| 3 | The owner does the Google Cloud Console steps, guided in Phase 2. | Only the owner can. |
| 4 | When setup finishes, a lock is saved in the database and `/setup` stops opening. | An app can't delete its own code on Vercel. |
| 25 | Claude may merge its own pull requests in this repository after their checks pass. It still stops after each phase. | Owner gave permission on 23 Dec 2026. |
| 5 | The owner tests on the live site after each phase. | The live site can't be opened from the build environment. |
| 14 | The home page shows only the title **"Industrial Training"**. It never shows the course code. The title is typed in Settings, not written in the code. | Owner's choice. |
| 24 | Leaders enter the course code in any common style. Capital letters, spaces and hyphens are ignored, so `CSE 4100`, `cse-4100` and `cse4100` all match. The code itself is stored in Settings and can be changed at any time, for example each semester. In the admin area the field is named **Code**. | Owner's choice. It is easy to guess, so approval, the ID card photo and the limits remain the real protection. |

## Told to the owner, no objection so far

| # | Decision | Why |
|---|---|---|
| 6 | A redeploy does **not** reopen setup. Only a new, empty database does. | Every merge is a redeploy. |
| 7 | Registration can't open until Google Drive is connected. | Registration needs a place for ID card photos. |
| 8 | Photos and documents can arrive in either order. | A certificate may be ready before the photos. |
| 9 | A group number is never given to a different team after an undo. If the same team is approved again, it gets its old number back. | Printed forms and folders may already carry the number. |
| 10 | The limit of 30 registrations per hour is a setting, with 30 as the default. | Several sections may register at once. |
| 11 | There is no maximum team size. Replaced by 60. | The spec gives none. |
| 12 | `docs/SPEC.md` may name the department. The code may not, except in the footer. | The spec must be saved in the repo. |
| 13 | Only invented students are used on the live site until Phase 13. Replaced by 63. | Test data must not mix with real records. |

## Chosen during planning

| # | Decision | Why |
|---|---|---|
| 15 | Preview deployments never connect to the database. They show a short notice. | They can receive the production database address, and login works only on the production site. |
| 16 | Migrations run during the production build, in one transaction holding a database lock. | Two runs can't collide, and a failed migration stops the deployment instead of breaking the live site. |
| 17 | The encryption key comes from the user name and password inside `DATABASE_URL`, not the whole address. | A harmless change, such as an added option, should not lock out the Google values. |
| 18 | Auth.js is used through its stable package, `next-auth` version 4. | Version 5 is still marked beta. |
| 19 | The login cookie only identifies the person. Roles are read from the database on every request. | Removing a teacher must work immediately. |
| 20 | The database driver is `pg`. | It supports interactive transactions and also works with a plain local database for tests. |
| 21 | TypeScript 6 rather than 7. | The lint tools for Next.js don't support version 7 yet. |
| 22 | If registration closes while a leader is filling in the form, the submission is refused. The typed text stays on the screen. | The closing date must be fair to everyone. |
| 23 | A team's status is worked out from completed steps, not typed in separately. | The status and the history can't disagree. |
| 26 | Migrations run **after** a successful build. | A failed build then leaves both the live site and the database untouched. |
| 27 | Migrations use a small runner of our own instead of the Drizzle one. | Drizzle's runner has no lock. Ours also refuses a migration that was edited after it was applied. |
| 28 | Failed queries are logged without their values. | The library prints them by default, and they can be phone numbers. |
| 29 | Every page is rendered on request. | The security policy needs a new random value each time. |
| 30 | The admin pages for one semester share one menu, so Companies opens inside a semester. The list itself is shared. | Simpler to move around. |
| 31 | During setup, only the browser that saved the Google values can become super admin. | "The first person to sign in" could otherwise be a stranger. |
| 32 | Login cookies are signed with a key made from a stored secret **and** the database password. | A stolen backup can't create logins. Changing the password signs everyone out. |
| 33 | An email that is already saved with another Google account is refused. | A university may give an old address to a new person. |
| 34 | Using the recovery code creates a new one. | A used code should not work twice. |
| 35 | Tests replace Google at the network level, outside the app. | The app then has no test login that could be left on by mistake. |
| 36 | The app runs in Vercel's Singapore region. | The database is there, and it is close to Bangladesh. |
| 37 | Other `vercel.app` addresses of the project redirect to the main one. | Google login works only on registered addresses. |
| 38 | The Google test sends the app's real login address. | Google rejects an invented address before it looks at the Client ID. It also lets the wizard say when the address is missing in Google. |
| 39 | Replaced by 90. Only super admins change semester settings and dates. Assigned teachers can read them. Teachers manage the student list. | The roles table gives opening and closing a semester to super admins only. |
| 40 | An upload adds new students and updates known ones. It never removes anyone. Rows with the same ID but different names are refused. | A short or wrong file must not delete students. |
| 41 | Replaced by 100. An archived semester can't be opened again. The app asks for confirmation first. | Archived records should stay as they were. |
| 42 | The home page shows the semester whose registration is open, or else the newest one that is not archived. | The next semester can be prepared while the last one is still open. |
| 43 | Teachers type their own name, designation and phone number on "My contact details". The email shown is their Google email. | Each teacher decides what is public. |
| 44 | Logos and banners are redrawn as WebP before they are saved. The logo fits in 512 x 256 and the banner is at most 1600 pixels wide. SVG files are refused. | Small files, no hidden photo details, and no scripts inside pictures. |
| 45 | Old `.xls` files are refused, with a message that explains how to save as `.xlsx`. | It avoids a large extra library for an outdated format. |
| 47 | From the university's student list, the app saves only **Roll** (as the student ID), Name and Section. Phone, registration number, credits, quota and the rest are ignored. | The app does not need them, so it should not hold them. |
| 46 | Wizard step 6 links to the same pages as Settings instead of repeating the forms. | One place to maintain. |
| 48 | The server reserves the Drive file ID before an upload starts. | The app never trusts a file ID sent by a browser, and it can always find and delete an unfinished upload. |
| 49 | Each folder is remembered by its purpose and by the connected account. A folder deleted in Drive is made again. | Two requests can't make the same folder twice, and changing the account starts clean. |
| 50 | Folders are named when they are first needed. Renaming a semester later does not rename its folder. | A stable name is easier to find. |
| 51 | A file whose content does not match its type is refused, also a JPG that is named PNG. | A wrong type often means a broken or renamed file. |
| 52 | If Google takes the permission back, registration closes by itself until Drive is connected again. | Leaders could not send the ID card photo. |
| 53 | Drive has its own page under App settings, with a connection test and an upload test. | Problems can be found without a student. |
| 54 | Replaced by 114. Leaders can pick only companies that a teacher has verified. They type the contact person themselves. | A company from a fake request must not appear in the list, and students should not see other people's contact details. |
| 55 | A registration keeps its own copy of the company details. There is no separate table for contact persons. | Old records stay as they were, and one table less has to agree with the others. |
| 56 | When the hourly limit is reached, the next team is refused and registration pauses until a super admin resumes it. The form stays filled in. The alert appears on every page of that semester. | Fake requests stop at once, and real leaders can send the same form later. |
| 57 | After the code is changed, every leader who has not registered has to enter the new one. | A code is mostly changed because strangers know it. |
| 58 | The ID card must be a JPG or PNG picture. It is uploaded when the form is sent. Choosing another photo deletes the unused one. | Nothing private is stored before the leader decides to send it. |
| 59 | A leader can't change a registration after sending it. A teacher can reject it for correction. | The teacher always checks exactly what was sent. |
| 60 | A registration can name at most 20 other members. | It stops a fake request from naming a whole class. |
| 61 | A student who is named in a team can't be removed from the student list. | The registration would lose a member. |
| 62 | The company website is optional. | Small companies may not have one. |
| 63 | The owner uploaded the real student list to the live site on 23 Dec 2026. From now on, the live database holds real data. | Owner's choice. Migrations and tests must never put it at risk, and real data still never enters the repository. |
| 64 | Approval needs two ticks: the ID card matches, and the class has no objection. "Company verified" can be ticked then or later. | The spec needs a verified company only before the email. |
| 65 | An approval is refused if the leader corrected the form after the admin opened the page. | The admin must approve what they have seen. |
| 66 | An approval stays valid when Google Drive fails. The team page then shows a button that makes the folder. | A problem at Google must not lose a decision. |
| 67 | A rejected leader can correct the form also after registration has closed or paused. | The decision may come after the closing date. |
| 68 | Blocking a Google account rejects its waiting registration. Accounts of teachers can't be blocked. | A blocked person can't correct a form, and nobody should lock out a colleague. |
| 69 | A leader can have one open request about members and one about the company. A newer one replaces the older one. | The admin always sees the latest wish. |
| 70 | When a team changes its company, its Drive folder is renamed and the old company stays in the records. | The folder should show where the team really is. |
| 71 | The reason of a rejection and private notes are not copied into the activity log. | They may contain personal details. |
| 72 | The printed forms are the owner's own Word files. A super admin uploads them for each semester, with words such as `{{students}}` where the app writes. | Owner's choice on 23 Dec 2026. The layout stays exactly as the department wants it, and nothing about it is in the code. |
| 73 | There are three downloads for each approved team: one letter for the team, mark sheets with one page for each student, and the rubrics page, which is the same for everyone. This replaces "one form per student" in the spec. | Owner's choice. The letter and the mark sheets go on the pad, the rubrics on normal paper. |
| 74 | On the mark sheet, only the student's name is filled in. Other words are available if the owner wants more later. | Owner's choice. |
| 75 | Replaced by 108. The app makes Word files, not PDF. | Word files print directly and can still be corrected. A PDF would need a large extra program that the free hosting can't run. |
| 76 | Replaced by 97. The space for the letterhead is one number for each semester. It is used for the letter and the mark sheets. | Asked for in the spec as an adjustable top margin. |
| 77 | Replaced by 84. Email uses its own Google connection. It may be another account than Drive. The app asks only for the right to send. | It can't read any email. |
| 78 | Replaced by 84. When Google does not answer, an email is marked "Not clear" and is never repeated by itself. A teacher looks in the Sent folder and answers. | A company must not get the same email twice. |
| 79 | The steps belong to the team's company. A new company starts again from "Approved". | The new company has to be asked too. |
| 80 | Steps can't be skipped, and the last one can be taken back. | The status is always true. |
| 81 | Replaced by 84. A reminder is offered 5 days after the last email, so also 5 days after a reminder. | The spec names the first one only. |
| 82 | Replaced by 84. Leaders get an email when they are approved or rejected, and when the documents are ready. A failed email never stops the decision. The page shows it. | These are listed in section 10 of the spec, and their steps exist now. |
| 83 | Replaced by 90. Only super admins change the forms and who signs them. Teachers use them. | Roles table in the spec. |
| 84 | The app does not send emails. A teacher writes to the company from their own email and presses **Email sent to company**. It needs no preview, no confirmation and no verified company. This replaces the email parts of the spec, also the automatic emails to leaders. | Owner's choice on 23 Dec 2026. |
| 85 | "Company verified" stays as a separate tick. It adds the company to the list that leaders can choose from. | A company from a fake request must not appear in that list. |
| 86 | A team without a reply 5 days after the email is still highlighted. The mark goes away when the company confirms or declines. | It works without sending emails. |
| 87 | The letter is signed by the course teacher of the semester and the Head. The course teacher is entered for each semester. Without an entry, it is the first teacher assigned to it. The Head is entered once in App settings. | Owner's choice. |
| 88 | A letter is not made while a name or designation is missing. | An unsigned letter must not be printed by accident. |
| 89 | Work stops after Phase 7. The remaining phases are listed in `TODO.md`. | Owner's choice on 23 Dec 2026. |
| 90 | There are three roles. **Super admins** can do everything. **Admins** can do the same, except choosing or removing super admins. **Course teachers** work with students and teams in their own semesters. See also 99. | Owner's choice on 23 Dec 2026. It replaces the roles table of the spec. |
| 91 | Only admins assign teachers to semesters. | Owner's choice. |
| 92 | The look follows the owner's "Course Choice" app: 14 px text, small labels, green tabs, white cards and pill labels. On a phone, buttons and fields stay 44 px high. | Owner's choice. Small targets are hard to press on a phone. |
| 93 | After signing in, people never see the home page. Staff see their list of semesters, and each semester has its own dashboard, teams, students and settings. Settings for the whole app are under "Admin settings". | Owner's choice. |
| 94 | The home page shows only the card with banner, semester and sign-in. The teachers' contact details and the dates moved to the leader's pages. | Same as the owner's other app. |
| 95 | The sign-in button is green with the Google logo on a white circle. This replaces Google's standard white button. | Same as the owner's other app. |
| 96 | Pages that are not built yet are not in the menu. | They made the admin area confusing. |
| 97 | The pad is A4. The Word files hold the space for the letterhead, 5 cm at the top. There is no margin setting. | Owner's choice on 23 Dec 2026. |
| 98 | The banner on the home page is cut to a wide 16:9 shape around its middle. This replaces "shown whole, never cropped" in the spec. | Same as the owner's other app. A square banner pushed the sign-in button off the screen. |
| 99 | Everything about a semester itself (create, dates, code, teachers, printed forms, lock, delete) is under Admin settings, for admins only. Inside a semester there are only Dashboard, Teams and Students. | Owner's choice on 23 Dec 2026. |
| 100 | "Archive" is now "Lock", and a locked semester can be unlocked. | Owner's choice. |
| 101 | A semester can be deleted only when it is locked and its name is typed. Its Drive folder goes to Google's trash first, where it stays 30 days. If Google Drive does not answer, nothing is deleted. | It can't be undone in the app. |
| 102 | Teachers can change the members, company and number of a group directly, and delete a group. A correction keeps the finished steps. Another company starts again. | Owner's choice. |
| 103 | A super admin can view the app as an admin or a teacher. The server then really refuses everything else, so the view is true. The setting can only take rights away. | Owner's choice. |
| 104 | The activity log keeps its entries when a team or a semester is deleted. | It must stay clear who deleted something. |
| 105 | There is no automatic backup. An admin presses **Back up now** for a semester, and the app saves one Excel file in Google Drive. This replaces the daily backup of the spec, and nothing deletes old files. | Owner's choice on 23 Dec 2026. |
| 106 | Backups are in their own Drive folder, outside the folder of the semester. | They must stay when a semester is deleted. |
| 107 | The Excel file is for reading and for typing data in again. The app can't load it back by itself. It has no ID card photos, printed forms, secrets or IP addresses. | Restoring would be a new feature. The student list in it can be uploaded again. |
| 108 | Every form can be downloaded as Word or PDF, for one group or for all approved groups in one file. Google Drive makes the PDF from the Word file. The helper document in Drive is deleted at once. | Owner's choice. The free hosting can't make PDFs from Word files, but Google can. |
| 109 | Teachers and admins move a student to another group, or out of a group, in the student list. It is saved with a button, because the arrow keys also change a list. A leader can't be moved before the team has another leader. | Owner's choice. |
| 110 | The course teacher on the letter is chosen from the list of people. Admins add teachers with a designation there. A name typed earlier is used until someone is chosen. This replaces the text fields of 87. | Owner's choice. |
| 111 | "+ New group" in the student list makes an approved group with the next number. The student leads it. The company and the leader's Google account are entered later. Until then, the group is left out of the letters, and its steps can't start. | Owner's choice. A letter without a company must not be printed. |
| 112 | Students are added to groups and taken out only in the student list, not on the page of a group. A whole group can still be deleted there. | Owner's choice. |
| 113 | An uploaded list shows the new students and every change (now, and after saving) first. Only these are saved. Other students are not touched. | Owner's choice. |
| 114 | Leaders and teachers always type the company. No earlier companies are shown. A teacher who verifies a company still sees if it was used before. | Owner's choice. |
| 115 | Groups made by a teacher do not count towards the hourly limit that pauses registration. | A teacher who makes many groups must not lock the students out. |
| 116 | A photo of an ID card that belongs to no registration is deleted a day later, when somebody starts a new upload. Counters of old tries are deleted too. | Personal photos must not stay without a reason. No daily job is needed. |
| 117 | The limit of registrations per hour starts at 100. Semesters that are not locked and had less were raised to 100. This replaces the 30 of 10. | Owner's choice, before the whole class registers. |
| 118 | The saved permission to send Gmail was deleted, and the database accepts only a Google Drive connection. Migration 0012 does this and 117. It is the one exception to "migrations change structure only", because the owner asked for both changes. It holds no real data. | Owner's choice. The app sends no emails (84). |
| 119 | After the visit, the leader uploads group photos (3 to 5 are asked for, one is enough), one PDF with the signed marking, and the presentation (.pptx or PDF). This replaces the certificates and the report of the spec. A tick or a warning sign shows what is missing. | Owner's choice on 24 Dec 2026. |
| 120 | Nobody accepts or returns these files, and the leader has no list of steps with dates. The leader can replace or remove a file as long as the semester is not locked. | Owner's choice. |
| 121 | The app names every file itself, such as "Group 03 - Photo 2.jpg". When the number of a group changes, its files get the new number too. Photos above 1.5 MB are made smaller on the phone first. | Owner's choice. Smaller photos save mobile data. |
| 122 | Limits: 10 MB for a photo, 20 MB for the PDF, 50 MB for a presentation. This replaces the 10 MB of the spec for these files. | Presentations with pictures are often larger than 10 MB. |
| 123 | Admins see all companies of all semesters in one list, and can merge several spellings into one. A locked semester keeps what was written. Names that differ only in endings such as "Ltd." are marked. | Owner's choice. |
| 124 | Teachers edit the email to companies in the semester, with words that the app fills in. The app shows the finished email and opens it as a draft in the teacher's own Gmail. It can't send anything. The email counts as sent only after the teacher says so. This extends 84. | Owner's choice. The app needs no permission for Gmail. |
| 125 | "Copy for CR" has three messages: students without a team, waiting teams, and missing documents. They hold no phone numbers or emails. | They are pasted into a group chat. |
| 126 | One test plays the whole way of a team without a break, also with the keyboard only and with extreme names. | Section 14 of the spec. The other tests check the parts. |
| 127 | The mark sheet also gets the student ID, the semester, the course title (the title of the app), the course code (the code of the semester) and the coordinator. The coordinator is the first course teacher assigned to the semester, also when somebody else signs the letter. What is not entered yet becomes a line to write on. This extends the earlier choice to fill in only the name. | Owner's choice on 24 Dec 2026. |
| 128 | The three empty forms (letter, mark sheet, rubrics) are in the public repository, in `forms/`. This is the only exception to section 4A of the spec. They hold the name and the logo of the university, but no person. The app does not read them, so a changed file still has to be uploaded under Printed forms. | Owner's choice on 24 Dec 2026, so that they can be edited here. |
| 129 | The app always uses the three forms from the folder `forms/`, for all semesters, and there is no upload any more. This replaces 72 and the last sentence of 128. A changed form also changes what is downloaded for older semesters. Files that were uploaded before stay in the database, but nothing uses them. | Owner's choice on 24 Dec 2026. |
| 130 | The address of a semester is made from its name, such as `/admin/s/winter-2027`. This replaces "random public IDs in addresses" of the spec for semesters only. Groups, students and files keep random IDs, and the older long addresses still work. A name without Latin letters keeps the ID. Two semesters can't have nearly the same name. | Owner's choice on 24 Dec 2026. The permission is checked on the server for every page, so the address does not have to be secret. |
| 131 | In a locked semester, the app also refuses to make or rename folders in Google Drive. One test tries every kind of change there. Only an admin can unlock a semester. | Owner's wish: nobody edits a locked semester. |
| 132 | The email to a company is signed by the course teacher of the semester, whoever sends it. When there are several, it is the one who is signed in, or else the first one. This replaces "your name" of 124. A phone number that a teacher hides is used only when that teacher sends the email. The email is addressed to HR, and the owner's own text is entered in the app, not here. | Owner's choice on 24 Dec 2026. |
| 133 | In the letter and the mark sheet, the text starts 3 cm from the top of the paper. This replaces the 5 cm of 97. | The owner measured the pad: its heading ends 1 inch from the top, and nothing is printed at the bottom. |
| 134 | Every list has the look of the "Load Assign" page of the owner's "Course Choice" app: numbers in one line above it, white rows, serial numbers, bold IDs, green lines between the parts, and a total at the end. Colour is only in single cells, so a group colours its own cell and not the whole row. | Owner's choice on 24 Dec 2026. |
| 135 | Lists are compact: 12.5 px light text, no bold, one line for each row, and the ID and the name in their own columns. This replaces the bold look of 134. A very long company name is cut and can be read by pointing at it. On a computer, the text of all pages is a little smaller to match (13 px). Phones keep the larger sizes. This replaces the 14 px of 92. | The owner chose "Design A" from three pictures on 24 Dec 2026. The first version broke the long names into four lines. |
| 136 | The app has exactly the design of the owner's "Course Choice" app, with the values taken from its code: colours, text sizes, header, tabs, cards, buttons, fields and lists. This replaces the approximations of 92, 134 and 135. Kept from 135: one line for each row, and the ID and the name in their own columns. Differences on purpose: serial numbers are a little darker, because the grey of Course Choice is too light for WCAG AA. Buttons outside lists stay 44 px high on phones, and change colour at once, because their text is hard to read during a fade. | The owner asked for the exact same design language on 24 Dec 2026. The project was read on GitHub and not changed. |
| 137 | The two lists on the dashboard of a semester use the small text of the other lists, and the names are not underlined. | Owner's wish on 24 Dec 2026. |
| 138 | **Students** has **Download Excel**. The file has two sheets with every student: "Student wise", sorted by student ID, and "Group wise", with a green line above each group, then the waiting teams and the students without a group. A search on the page does not change the file. It holds no phone numbers and no emails, and can also be downloaded from a locked semester. | Owner's wish on 24 Dec 2026. The contacts are left out, because such a list is passed on easily. |
| 139 | "Copy for CR" also has a message with the rejected teams. It does not hold the reason. A rejected team is left out when all its students are in another team. | Owner's wish on 24 Dec 2026. The reason is written for the leader, and the message goes to the whole class. |
| 140 | A teacher can approve a rejected team on its page, without a new form from the leader. The photo of the ID card was deleted with the rejection, so the teacher ticks "I checked the students myself" instead of "The ID card matches". It is refused when a student is in another approved team, when the leader has sent a new form in the meantime, or while the leader's account is blocked. | Owner's wish on 24 Dec 2026. |
| 141 | A teacher can also change a rejected team back to pending. The form stays as it was sent, and the leader sees "Waiting for approval" again. A waiting team without an ID card photo is approved with the tick "I checked the students myself". | Owner's wish on 24 Dec 2026. |
| 142 | The company fields have plain titles, such as "Name of the HR officer or responsible person" instead of "HR or contact person", each with a short help text. A phone number or an email is refused in the fields for the name and the job title. | On 24 Dec 2026, leaders wrote phone numbers as the contact person. |
| 143 | An admin marks companies as full in the settings of a semester, where every company is listed with its students. Leaders see the full companies in a red box, and the app refuses a form or a request with such a company, also in another spelling ("Ltd.", capitals, spaces). Teams that registered before stay, and a teacher can still put a team there. | Owner's wish on 24 Dec 2026, because too many students chose the same company. A form that is refused at once needs no rejection. |
| 144 | Companies are managed in each semester, also by its course teachers. This replaces the page for all semesters and the box in the settings (143). The list has the companies of waiting and approved groups as they are now, and the marked ones. Different details are different rows until somebody merges them. | Owner's wish on 24 Dec 2026. A company that was changed or rejected should not stay in the list. |
| 145 | A main company is offered to the leaders in the registration form. This replaces the rule that no earlier companies are shown, but only for companies that a teacher has chosen. Leaders see its name, address and website before they choose, but not its contact. All its groups share the name, website, address and contact. The kind of work and the dates belong to each group. | Owner's wish on 24 Dec 2026. The contact of a company is not for the whole class. |
| 146 | A super admin can download the whole database and, separately, all files of the teams. The zip of the database has the data for the restore page, and a standard SQL file for common tools. The Google Client Secret, the permission for Drive and the login keys are not in it. | Owner's wish on 26 Dec 2026, to move the app to any hosting later. |
| 147 | The browser collects the files from Drive and makes the zip. It fetches a file again when it arrives incomplete, starts a new zip after 400 MB, and lists what could not be saved. | A server on the free plan may work for only a minute. |
| 148 | A restore replaces everything in the app, also locked semesters. The super admin sees a red warning with the numbers of both states, waits ten seconds and confirms. If the app has a semester, the browser first downloads the current database. The person must be a super admin in the backup too. Everything is restored, or nothing. The app keeps its own Google login, Drive and recovery code. It reads only data from the file and never runs commands from it. | Owner's wish on 26 Dec 2026. The copy of the current state makes a mistake repairable. |
| 149 | The restore of the files looks for each file in the connected Drive first. Only missing ones are sent, straight from the browser to Google, and checked by kind and size. It can be stopped and started again. | The Drive usually stays the same after a move. |
| 150 | A backup of an older version can be restored as long as its columns still exist. A migration that renames or removes a column must also teach `src/server/services/restore.ts` the old name. | Old backups must stay useful. |
| 151 | A restore signs everyone out, on every device. It makes a new key for the login cookies. A restore that fails changes nothing, so nobody is signed out. | Owner's wish on 26 Dec 2026. |
| 152 | The zip files are named `Project-Name-Database-2027-01-05.zip` and `Project-Name-Files-2027-01-05.zip`: the title of the app, what is inside and the day in Dhaka. No time, no spaces and no underscores. Two downloads on one day get a number from the browser. | Owner's wish on 26 Dec 2026. |
| 153 | A teacher can write one email for several groups of the same company. The groups are ticked in the list, or all that are not emailed yet with one press. Each group stands in the email with its own dates and students. Only groups of one company go together, also when it is spelled differently, so no company sees the students of another one. All groups are marked as emailed at once, or none. The answer of the company and the forms stay separate for each group. | Owner's wish on 27 Dec 2026, because several groups go to one company. |
| 154 | A very long email is not put into the address that opens Gmail. The teacher copies the text and pastes it. | Browsers and Gmail refuse very long addresses. |
| 155 | Long lists stay light: a field that offers all groups gets them only when it is touched, and hidden windows are drawn only when they are opened. | With 300 students, the page held more than 20,000 hidden entries, which is slow on a phone. |
| 156 | What somebody types about a company is never replaced by the details of a main company, also when the name is the same. It becomes a row of its own, until a teacher merges the rows and chooses the main one. The details of a main company are used only when it is chosen from the list. After a rejection, the form shows every field with the earlier answers. This replaces the part of 145 that all groups of a main company share its details without a merge. | Owner's wish on 27 Dec 2026. A leader could not correct a wrong email, because the company was a main one. |
