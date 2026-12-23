# Progress

| Phase | Status |
|---|---|
| 0. Plan | Done |
| 1. Skeleton and deploy | Done. The owner confirmed it on the live site |
| 2. Setup wizard and Google login | Done. The owner signed in on the live site |
| 3. Semesters and students | Done. Live, and the owner asked for the next phase |
| 4. Google Drive | Done and live. The owner has not reported the result of the two tests with the real Google Drive |
| 5. Registration | Built and tested. Waiting for the owner to check it on the live site |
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
- Phase 5: register an invented team. Say if students know their registration number better than their Roll, which is used as the ID.
- Phase 7: student form, rubric and company email text.

## Must be done in the next phases

- Phase 6: make the team folders (ID Card, Documents, Photos, Report) with `ensureFolder`.
- Phase 7: add step 5 to the wizard for new deployments.
- Phase 6: approving a team fills `student_locks` and adds or links the company in `companies`.
- Phase 6: rejecting deletes the ID card and opens the form again with the old values. Correcting must also work after registration has closed.
- Phase 7: also send the "registration is paused" alert by email.
- Phase 7: copy the templates to a new semester. Today it copies the code and the hourly limit.
- Phase 9: the daily job removes uploads that were never finished, and ID cards that belong to no team.
- Phase 9: show the activity log. Actions are already recorded.
- Phase 9: leave `session_secret`, `google_credentials` and all hashes out of backups.

## To verify later

- Phase 4: direct upload from a browser to the real Google Drive, and whether the university allows its accounts to connect.
- Phase 7: what Google shows when Gmail is connected to an unverified app, and whether the university's Google administrator allows it.
