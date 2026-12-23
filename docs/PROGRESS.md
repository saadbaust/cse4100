# Progress

| Phase | Status |
|---|---|
| 0. Plan | Done |
| 1. Skeleton and deploy | Done. The owner confirmed it on the live site |
| 2. Setup wizard and Google login | Done. The owner signed in on the live site |
| 3. Semesters and students | Done. Live, and the owner asked for the next phase |
| 4. Google Drive | Done and live. The real Google Drive is connected |
| 5. Registration | Done and live. The owner asked for the next phase |
| 6. Approval and teams | Done and live. The owner asked for the next phase |
| 7. Company email and printed forms | Built and tested. Waiting for the owner to check it on the live site |
| 8. Leader page and uploads | Not started |
| 9. Other features | Not started |
| 10. Full review | Not started |
| 11. User scenario tests | Not started |
| 12. Optimization | Not started |
| 13. Handover | Not started |

## Waiting for the owner

- Phase 7: connect the email account, upload the three forms and print one team on the pad.
- Phase 7: paper size of the pad, height of its printed part, and who signs the letter now.
- Phase 7: the owner's own email text. Until then, the app uses a neutral one.
- Keep registration closed except while testing, because the real student list is on the live site.

## Must be done in the next phases

- Phase 8: fill the column "Missing" on the Teams page with photos and documents, and replace the simple page at `/team`.
- Phase 9: automatic emails for a returned file and for the deadline in 3 days.
- Phase 9: leave the encrypted Google connections out of backups too.
- Phase 9: the daily job removes uploads that were never finished, and ID cards that belong to no team.
- Phase 9: show the activity log. Actions are already recorded.
- Phase 9: leave `session_secret`, `google_credentials` and all hashes out of backups.

## To verify later

- Phase 4: direct upload from a browser to the real Google Drive, and whether the university allows its accounts to connect.
- Phase 7: what Google shows when Gmail is connected to an unverified app, and whether the university's Google administrator allows it.
