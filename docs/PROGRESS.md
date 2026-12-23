# Progress

| Phase | Status |
|---|---|
| 0. Plan | Done |
| 1. Skeleton and deploy | Done. The owner confirmed it on the live site |
| 2. Setup wizard and Google login | Built and tested with a fake Google. Waiting for the owner to sign in on the live site |
| 3. Semesters and students | Not started |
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

- Phase 3: logo, banner and student list format.
- Phase 7: student form, rubric and company email text.

## Must be done in the next phases

- Phase 3: check that a teacher is assigned to the semester in the address. No semester exists yet, so staff pages only check for staff.
- Phase 3: let the super admin change the Google values and app details in Settings.
- Phases 3, 4 and 7: add steps 4 to 6 to the wizard for new deployments.
- Phase 9: leave `session_secret`, `google_credentials` and all hashes out of backups.

## To verify later

- Phase 2: real Google sign-in on the live site. Only a fake Google could be used in the tests.
- Phase 4: direct upload from a browser to Google Drive. The Google pages could not be opened from the build environment, so test this early in the phase.
- Phase 7: what Google shows when Gmail is connected to an unverified app, and whether the university's Google administrator allows it.
