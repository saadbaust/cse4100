# Progress

| Phase | Status |
|---|---|
| 0. Plan | Done |
| 1. Skeleton and deploy | Done. The owner confirmed it on the live site |
| 2. Setup wizard and Google login | Done. The owner signed in on the live site |
| 3. Semesters and students | Done. Live, and the owner asked for the next phase |
| 4. Google Drive | Done and live. The real Google Drive is connected |
| 5. Registration | Done and live. The owner asked for the next phase |
| 6. Approval and teams | Built and tested. Waiting for the owner to check it on the live site |
| 7. Company email and printed forms | Not started |
| 8. Leader page and uploads | Not started |
| 9. Other features | Not started |
| 10. Full review | Not started |
| 11. User scenario tests | Not started |
| 12. Optimization | Not started |
| 13. Handover | Not started |

## Waiting for the owner

- Phase 6: approve, reject and undo an invented team.
- Keep registration closed except while testing, because the real student list is on the live site.
- Phase 7: student form, rubric and company email text.

## Must be done in the next phases

- Phase 7: add step 5 to the wizard for new deployments.
- Phase 7: "Undo the approval" must warn when the company was already emailed.
- Phase 7: mark "Company declined". The leader then uses the existing request for a new company.
- Phase 7: also send the "registration is paused" alert by email.
- Phase 7: copy the templates to a new semester. Today it copies the code and the hourly limit.
- Phase 8: fill the column "Missing" on the Teams page with photos and documents, and replace the simple page at `/team`.
- Phase 9: the daily job removes uploads that were never finished, and ID cards that belong to no team.
- Phase 9: show the activity log. Actions are already recorded.
- Phase 9: leave `session_secret`, `google_credentials` and all hashes out of backups.

## To verify later

- Phase 4: direct upload from a browser to the real Google Drive, and whether the university allows its accounts to connect.
- Phase 7: what Google shows when Gmail is connected to an unverified app, and whether the university's Google administrator allows it.
