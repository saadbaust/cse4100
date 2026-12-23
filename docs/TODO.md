# To do

The owner asked on 23 Dec 2026 to stop after Phase 7 and to use the app as it is. Nothing below is built. The full rules are in `SPEC.md`, and later agreements are in `DECISIONS.md`.

The app works today up to the moment when a team has collected its printed forms.

## Phase 8: Leader page and uploads

- [ ] Leader page: what to do now, and all steps with dates. Today `/team` shows a short message only.
- [ ] Uploads for each member: completion certificate and signed form.
- [ ] Uploads for each team: 3 to 5 photos and one report. PDF, JPG or PNG, up to 10 MB each.
- [ ] Make photos smaller in the browser. Explain what to do when a phone's photo format can't be read.
- [ ] A teacher accepts a file or returns it with a comment. The leader replaces a returned file.
- [ ] Files after the deadline are accepted and marked "Late".
- [ ] Show the leader the date and time of every upload.
- [ ] Steps: photos submitted, documents submitted, rubric received, complete.
- [ ] Show missing photos and documents in the column "Missing" on the Teams page.

## Phase 9: Other features

- [ ] List of students without a team, with "Copy for CR".
- [ ] Copy pending teams and missing documents for CR.
- [ ] Presentation schedule, visible to the leader.
- [ ] Notices with sample files.
- [ ] Companies page with the history of teams.
- [ ] Print list of teams and companies.
- [ ] Page for the activity log. Actions are already recorded.
- [ ] One button that deletes all ID card photos at the end of a semester, and a file export without them.
- [ ] Daily job: remove uploads that were never finished and ID cards that belong to no team, and back up the database.
- [ ] Leave `session_secret`, `google_credentials`, the Google connection and all hashes out of backups.

## Phases 10 to 13

- [ ] Phase 10: strict review of the whole code and the full Git history, written in `REVIEW.md`.
- [ ] Phase 11: run every scenario in section 14 of the spec.
- [ ] Phase 12: measure and improve speed. Target: Lighthouse mobile score of 90 or more.
- [ ] Phase 13: guide for teachers, setup guide, and removal of sample data.

## No longer planned

- Sending emails from the app (decision 84). This includes the automatic emails and email alerts in section 10 of the spec.

## Good to know until then

- **There is no backup made by the app yet.** Neon keeps its own short history.
- When too many teams register within an hour, the warning appears only on the admin pages.
