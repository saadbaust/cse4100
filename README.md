# Industrial Attachment App

A tracking system for a university industrial attachment course: team registration, approval, company email, printed forms, and document collection.

This repository holds **code only**. A new deployment starts empty, and all data is entered through the app.

- [Guide for course teachers](docs/TEACHER-GUIDE.md)
- [Setup guide](docs/SETUP-GUIDE.md)
- [Specification](docs/SPEC.md)
- [Plan: tables, pages, folders](docs/PLAN.md)
- [Decisions](docs/DECISIONS.md)
- [Progress](docs/PROGRESS.md) and [what is left](docs/TODO.md)
- [Review](docs/REVIEW.md)

The empty forms that the app fills in are in [`forms/`](forms). A changed file is used after the next deployment. There is no upload in the app.

## Development

Needs Node.js 24 and PostgreSQL. Tests create and delete their own databases on `postgres://postgres:postgres@127.0.0.1:5432`; set `TEST_DATABASE_SERVER` to use another server.

```
npm ci
npm test              # unit and integration tests
npm run build
npm run test:e2e      # browser tests, needs a build
```
