<!-- senior-loop -->
# Fellow
A multi-tenant project collaboration platform: organizations, role-based access, private projects, a realtime Kanban board, comments, activity history, notifications, and search.

## Stack
Next.js, React, Drizzle, PostgreSQL (`pg`), Tailwind CSS, TypeScript, Zod, Vitest

## Run locally
```bash
npm install
cp -n .env.example .env   # then fill it in
npm run db:migrate
npm run db:seed
npm run dev
```

## Check your work
```bash
npm test
npm run typecheck
npm run lint
# focused: test:coverage, test:security, test:concurrency, test:realtime, test:ui
```
Tests need `TEST_DATABASE_URL`, a database separate from the dev one.

## Layout
- `deploy/`
- `src/`: app, components, db, features, lib, server, shared, types
- `tests/`: concurrency, db, helpers, integration, realtime, security, setup, ui, unit
- `workers/`

## Rules
- Before writing code, explain your plan in plain English and wait for my OK.
- Make small changes: one slice a user can do end to end, readable in about two minutes.
- Never delete or rewrite files I did not mention.
- No new libraries, and no changes to stored data shapes, without asking.
- If the same bug survives two fixes, stop and tell me what you learned so I can restart clean.
- Money and quantities are stored as integer minor units (`amount_cents`). Keep each column's type and never do this math in floating point.
- In your summary, point me to every changed line that touches money, deletes or reshapes data, controls access, or sends data outside the app.

## Done means
Tests and typecheck pass where the project has them, and I have opened the page and seen it work.
