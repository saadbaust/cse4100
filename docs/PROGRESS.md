# Progress

| Phase | Status |
|---|---|
| 0. Plan | Done |
| 1. Skeleton and deploy | Done. The owner confirmed it on the live site |
| 2. Setup wizard and Google login | Done. The owner signed in on the live site |
| 3. Semesters and students | Built and tested. Waiting for the owner to check it on the live site |
| 4. Google Drive | Not started |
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

- Phase 3: upload the logo and banner in App settings. Send the column names of the student list if the upload does not recognise them.
- Phase 7: student form, rubric and company email text.

## Must be done in the next phases

- Phase 4: refuse to open registration until Google Drive is connected (decision 7). The switch can already say "open", but nobody can register before Phase 5.
- Phases 4 and 7: add steps 4 and 5 to the wizard for new deployments.
- Phase 6: a student in an approved team can't be deleted.
- Phase 7: copy the templates to a new semester. Today it copies the code and the hourly limit.
- Phase 9: show the activity log. Actions are already recorded.
- Phase 9: leave `session_secret`, `google_credentials` and all hashes out of backups.

## To verify later

- Phase 4: direct upload from a browser to Google Drive. The Google pages could not be opened from the build environment, so test this early in the phase.
- Phase 7: what Google shows when Gmail is connected to an unverified app, and whether the university's Google administrator allows it.
