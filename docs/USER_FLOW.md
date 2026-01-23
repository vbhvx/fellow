# User flow (Rivet flow, adapted to Fellow)

Owner decision: **Clerk stays the identity layer.** Sign-up, login, email verification, OAuth, 2FA
and password recovery are Clerk's. Everything else in the flow is Fellow's own and keyed by the Clerk
user (`users.clerk_id`). Rivet nouns map to Fellow like this: workspace -> organization, project ->
project (kanban board), template -> board template, starter kit/deployments/add-ons -> dropped.

## Pages

| Step | Route | Notes |
|---|---|---|
| 1 Landing | `/` | static `public/landing/index.html` when signed out; signed-in users go to `/dashboard` |
| 2 Public pages | `/explore`, `/pricing`, `/about`, `/contact`, `/guide` (+ `/docs` API reference) | static pages. Pricing now shows Free, Pro ($19), Enterprise ($79) with buttons to `/register?plan=...`. Contact is a mailto form, not stored |
| 3 Sign up / log in | `/register`, `/login` | Clerk widgets. Sign-up shows the chosen plan banner and returns to `/onboarding?plan=`; login honours `?redirect_url=` (return-to) |
| 5 Onboarding | `/onboarding/1..4` | forced until finished (see Rules). 1 profile (name, role, company), 2 preferences (use case, time zone, language, email notices), 3 first organization + board from a template (idempotent on retry), 4 launch checklist, then "Finish onboarding" |
| 6 Dashboard | `/dashboard` | stats, quick actions, get-started checklist, plan usage meters, projects, my/overdue tasks |
| 7 Sections | `/templates` (Explore), `/projects/[id]` (Projects), `/insights` (Analytics), `/inbox` (Messages), notifications bell (Notifications), `/account` (User profile) | see Deviations |
| 8 Account | `/settings`, `/billing`, `/security`, `/help` | settings: name, language, time zone, notices, organizations. Billing is simulated. Security: link to Clerk's profile plus own API keys |
| 9 Lifecycle | sign out (navbar / settings), `/settings` danger zone, `/reactivate` | deactivate and delete need the account email typed |

## Rules block

| Rule | Where |
|---|---|
| Logged-out on protected page -> login, then back | `src/middleware.ts` redirects to `/login?redirect_url=<path>`; Clerk's SignIn returns there |
| Unfinished onboarding redirects every page | `src/app/(app)/layout.tsx` (server, DB) via `gateRedirect`; `/onboarding` is its own group |
| Logged-in on login/signup -> dashboard | `src/middleware.ts` |
| Unknown addresses -> dashboard / login | `src/app/[...rest]/page.tsx` (`/api/*` keeps its JSON 404) |
| API keys need a verified email | `ApiKeyService.create` (checks `users.email_verified_at`, refreshing from Clerk) |
| Destructive actions need confirmation | typed account email (see below). API keys cannot reach these endpoints |
| Deactivated account -> reactivate | `(app)` layout redirects to `/reactivate`; API/JWT/key access is refused |

## Covered by Clerk (Rivet item -> status)

- Own signup/login forms, password hashing: Clerk. The legacy bcrypt/JWT `api/v1/auth/*` routes remain unchanged for existing tests and API clients.
- Email verification and resend: Clerk's own flow. Fellow shows an in-app banner linking to `/account` and mirrors the state into `users.email_verified_at` (set at link time and re-checked via Clerk's backend API when needed).
- OTP / 2FA, authenticator and recovery codes, "emailed code": Clerk (enable in the Clerk dashboard). Not rebuilt. "Email codes need a verified email" is therefore Clerk's rule.
- OAuth (Google/GitHub): Clerk, shown when configured in the Clerk dashboard.
- Password recovery and "sign out everywhere after reset": Clerk. Change password, sessions list and revoke: Clerk's `UserProfile` at `/account` (linked from Security).
- Password confirmation for destructive actions: replaced by typed confirmation (the user retypes their email). Clerk re-authentication was not used.

## What Fellow owns (migration `0007_account_flow.sql`, additive)

- `users`: `onboarding_step`, `onboarding_completed_at`, `email_verified_at`, `deactivated_at`, `deleted_at`, `prefs` (jsonb). Existing users who already belong to an organization are marked onboarded by the migration.
- `api_keys` (SHA-256 hash only, shown once, `flw_` prefix, Bearer auth, max 10 active, ignored while deactivated/deleted), `subscriptions`, `payment_methods`, `invoices`, `support_threads`, `support_messages`.

## API additions (`/api/v1`)

`account` (GET/PATCH), `account/onboarding` (GET/POST step 1-3), `account/onboarding/finish`, `account/checklist`, `account/plan`, `account/deactivate`, `account/reactivate`, `account/delete`, `account/api-keys` (+`/[keyId]` DELETE), `billing` (GET), `billing/plan|cancel|resume`, `billing/cards` (+`/[cardId]`), `support/threads` (+`/[threadId]` GET/POST/PATCH), `templates`, `templates/[id]/use`, `organizations/[id]/insights`. State-changing calls check `Origin` against the host (same-origin) and the sensitive ones (keys, billing, deletion) refuse API-key auth. Not yet in `docs/openapi.yaml`.

## Billing (simulated)

No payment provider and no money. Plans are the existing usage plans (`free`, `pro`, `enterprise`) and differ by usage limits only (boards, member seats, cards, API requests per day). Only organization owners manage billing; choosing a paid plan needs a stored simulated card (Luhn-checked, only brand/last4/expiry kept), writes an invoice and updates `organizations.plan`. Cancel / resume at period end work; a cancelled plan falls back to Free lazily the next time billing is read after the period ends (no scheduler). A plan picked on the pricing page becomes a 14 day simulated trial when onboarding finishes. Plans are changed through billing only; `UsageService.setOrganizationPlan` is still the internal path used by tests and the seed.

## Deactivation and deletion

- Deactivate: sets `deactivated_at`, revokes Clerk sessions (when `CLERK_SECRET_KEY` is set), API keys and old tokens stop working, data is kept. Signing in again lands on `/reactivate`.
- Delete: permanent. Organizations where the user is the only member are removed with their projects and tasks; the user's memberships, keys, cards, support threads, notifications and subscriptions are deleted; the `users` row is kept as an anonymized tombstone (`deleted+<id>@deleted.invalid`, name "Deleted user") so other members' cards and comments keep a valid author. Blocked (409) while the user is the only owner of an organization that still has other members. The Clerk user is deleted through the Clerk backend API when keys exist; the response reports `clerk: done | skipped | failed`. Without keys the app data is still removed and Clerk is skipped.

## Deviations

- Products/add-ons, starter kit, deployments, regions/environments, tech-stack and theme (the app has no dark theme): dropped.
- Files: not built (the app has no file storage); the checklist and sections do not reference it.
- Notifications: the existing bell dropdown, no separate page. Profile: Clerk's `/account` plus `/settings`.
- Support has no staff console: threads are stored in the app database and an automatic acknowledgement is added; replies from staff would be written to `support_messages` directly.
- Explore is `/templates` in-app (`/explore` is the public static page). Analytics shows task flow and API requests per day for one organization.
- Rate limits reuse the app's Postgres-backed limiter (shared across instances), not in-process memory. Clerk rate-limits its own auth endpoints.
- Without Clerk keys the pages cannot render (pre-existing: `ClerkProvider` needs `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` even to build); the server code that talks to Clerk's backend API is skipped gracefully when `CLERK_SECRET_KEY` is missing.

## Running the tests

```
createdb fellow_flow_scratch   # any local scratch database
DATABASE_URL=postgresql://localhost:5432/fellow_flow_scratch \
TEST_DATABASE_URL=postgresql://localhost:5432/fellow_flow_scratch npm test
```
`tests/integration/account-flow.test.ts` covers onboarding, the rules helpers, API keys, same-origin and confirmation, billing, templates, support, insights and deletion. Middleware, layouts and the Clerk widgets are not covered by automated tests (they need Clerk keys and a browser); `npm run test:ui` (the existing smoke script) was not updated.
