# Progress

| Phase | Status |
|---|---|
| 0. Plan | Done |
| 1. Skeleton and deploy | Done. The owner confirmed it on the live site |
| 2. Setup wizard and Google login | Done. The owner signed in on the live site |
| 3. Semesters and students | Done. Live, and the owner asked for the next phase |
| 4. Google Drive | Built and tested with a fake Google Drive. Waiting for the owner to connect the real one |
| 5. Registration | Not started |
| 6. Approval and teams | Not started |
| 7. Company email and printed forms | Not started |
| 8. Leader page and uploads | Not started |
| 9. Other features | Not started |
| 10. Full review | Not started |
| 11. User scenario tests | Not started |
| 12. Optimization | Not started |
| 13. Handover | Not started |

## Waiting for the owner

- Phase 4: connect Google Drive and run the two tests on the page.
- Before Phase 5: confirm that Roll is the student ID that students know.
- Phase 7: student form, rubric and company email text.

## Must be done in the next phases

- Phase 6: make the team folders (ID Card, Documents, Photos, Report) with `ensureFolder`.
- Phase 7: add step 5 to the wizard for new deployments.
- Phase 6: a student in an approved team can't be deleted.
- Phase 7: copy the templates to a new semester. Today it copies the code and the hourly limit.
- Phase 9: the daily job removes uploads that were started but never finished.
- Phase 9: show the activity log. Actions are already recorded.
- Phase 9: leave `session_secret`, `google_credentials` and all hashes out of backups.

## To verify later

- Phase 4: direct upload from a browser to the real Google Drive, and whether the university allows its accounts to connect.
- Phase 7: what Google shows when Gmail is connected to an unverified app, and whether the university's Google administrator allows it.
