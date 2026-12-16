# Implementation Status

Last updated: 2026-12-16. Never mark a milestone complete without executed evidence.
Legend: `pending` · `in progress` · `blocked` · `complete`

| Milestone                                     | Status           | Tests                                                             | Notes                                                 |
| --------------------------------------------- | ---------------- | ----------------------------------------------------------------- | ----------------------------------------------------- |
| M00 Repository discovery & product setup      | complete         | n/a (docs only)                                                   | See report below                                      |
| M01 Monorepo foundation                       | complete (local) | engine 1, validation 2, api 6, web 4 — all passed, 0 skipped      | CI workflow written but not yet run on a remote       |
| M02 Identity, security & account settings     | complete (local) | engine 1, validation 7, api 41, web 13 — all passed               | See M02 report; browser smoke test not done           |
| M03 Core decision workspace                   | complete (local) | engine 1, validation 7, api 60, web 27 — all passed               | See M03 report; no browser/E2E run yet                |
| M04 Variables, assumptions & templates        | complete (local) | contracts 6, validation 14, api 98, web 35, engine 1 — all passed | See M04 report; no browser/E2E run yet                |
| M05 Decision engine v1                        | pending          | —                                                                 |                                                       |
| M06 Scenario management                       | pending          | —                                                                 |                                                       |
| M07 Visual workspace & comparison             | pending          | —                                                                 | Critical vertical slice + E2E                         |
| M07.5 Product validation & calculation review | pending          | —                                                                 | Not defined in the supplied spec — see DECISIONS D-01 |
| M08 Sensitivity & explanations                | pending          | —                                                                 |                                                       |
| M09 Outcomes, actions & reviews               | pending          | —                                                                 |                                                       |
| M10 Optional AI assistance                    | pending          | —                                                                 | Adapter only; `AI_ENABLED=false`                      |
| M11 Exports, entitlements & monetization      | pending          | —                                                                 | Payments stay disabled                                |
| M12 Hardening, beta & release                 | pending          | —                                                                 |                                                       |

## Current milestone

M00–M04 complete (locally verified). M05 (decision engine v1) next.

## M00 report

**Repository state.** `x:\Web Dev\whatif-studio` contained only `docs/WHATIF_STUDIO_MASTER_IMPLEMENTATION_SPEC.md` (79 KB, read in full). No code, no Git repo, no CI. `git init -b main` was run; nothing existed to remove or overwrite.

**Environment (verified by running the commands).**

| Tool       | Version                    | Note                                                                         |
| ---------- | -------------------------- | ---------------------------------------------------------------------------- |
| Node.js    | v24.22.1                   | Spec asks for a pinned LTS; see D-03                                         |
| Corepack   | 0.36.0                     | Available                                                                    |
| Yarn       | 1.22.22 (global classic)   | Berry required by spec; to be activated in M01 via Corepack `packageManager` |
| Git        | 2.50.0                     |                                                                              |
| Docker     | 29.9.3                     | Available for Compose Postgres                                               |
| PostgreSQL | 18.7 local service running | Port/credentials not inspected; see D-04                                     |

**Files created.** `.editorconfig`, `.gitignore`, `CONTRIBUTING.md`, and the five docs under `docs/`.

**Acceptance.** Repository report exists (this section); product docs present in `docs/`; open questions recorded; no existing functionality removed. Passed. No tests were applicable.

**Known limitations.** Spec does not contain "Revision 1.1" text or an M07.5 milestone (D-01, D-02).

## M01 report (complete — verified locally)

**Implemented.** Yarn 4.19.0 (Corepack, `packageManager`, node-modules linker, install scripts allowlisted via `dependenciesMeta`), Node pinned `24` (`.nvmrc`, `engines`). Workspaces: `apps/web` (React 19, Vite 7, Tailwind 4, React Router, TanStack Query, responsive shell, live system-status panel), `apps/api` (NestJS 11: `GET /api/v1/health` with app and database reported separately, 503 when DB is down, `/health/live`; request-ID middleware; one-line-per-request JSON logs without bodies or query strings; consistent error envelope; zod-validated env that fails fast without echoing values; CORS allowlist), `packages/{contracts,validation,decision-engine,config}`. Prisma 6 schema (`app_meta` only; domain models come with M02+), seed script, Docker Compose Postgres (host port 5433), `.env.example` (`AI_ENABLED=false`, no keys), ESLint (incl. engine-purity import/global restrictions), Prettier, GitHub Actions CI with a Postgres service.

**Migrations.** `prisma/migrations/20261216000000_init` (generated with `prisma migrate diff`) was applied with `yarn db:migrate` to a real PostgreSQL: "All migrations have been successfully applied."

**Executed results (this machine, 2026-12-16).**

| Gate                                  | Result                                                                                |
| ------------------------------------- | ------------------------------------------------------------------------------------- |
| `yarn install`                        | passed (not yet re-run with `--immutable` on a clean checkout)                        |
| `yarn format:check`                   | passed                                                                                |
| `yarn lint`                           | passed                                                                                |
| `yarn typecheck` (all workspaces)     | passed                                                                                |
| `yarn test`                           | engine 1/1, validation 2/2, api 5 passed + 1 skipped, web 4/4                         |
| `yarn build`                          | passed (api + web)                                                                    |
| API boot (built, `node dist/main.js`) | started; `/health/live` 200; `/health` 503 with `app: up, database: down` as designed |

**Database verification.** Docker Desktop is not installed on this machine, so verification used a throwaway PostgreSQL (npm package `embedded-postgres`, installed only in the session scratch folder, port 54329, not part of the repo). Against it: `yarn db:migrate` applied; `yarn db:seed` ran twice (idempotent); `yarn test` with `TEST_DATABASE_URL` passed all 6 API tests including the real-database health test (app up, database up). `yarn install --immutable` succeeded. The throwaway server was stopped afterwards.

**Still unverified.** `docker compose up` (`yarn db:up`) has never been run; the GitHub Actions workflow has never run (no remote); the web dev server was not opened in a browser.

## M02 report (complete — verified locally)

**Implemented.** Register, login, logout, session refresh (token rotation), forgot/reset password (1-hour single-use token, revokes all sessions), email verification (24 h token, resend), `GET/PATCH /users/me` (display name, locale, time zone, preferred currency, AI-consent flag default off, onboarding completion), change password (revokes other sessions), account deletion with 30-day purge. Security: Argon2id, hashed opaque session and email tokens, default-deny global session guard with explicit `@Public()`, CSRF origin check, in-memory auth rate limit with `Retry-After`, helmet headers, `no-store` on errors, strict Zod validation with `422 VALIDATION_FAILED` and field errors, audit events without PII. Frontend: landing, sign in/up, forgot/reset, verify email, onboarding (skippable), protected routes, settings (preferences, email status, password, delete with confirmation), token read from URL fragment and removed from the address bar.

**Migration.** `20261216071617_auth_accounts` (users, sessions, password_reset_tokens, email_verification_tokens, audit_events), applied to a real PostgreSQL.

**API.** `POST /auth/{register,login,logout,refresh,forgot-password,reset-password,verify-email,resend-verification}`, `GET/PATCH /users/me`, `POST /users/me/password`, `DELETE /users/me`.

**Executed results.** format:check, lint, typecheck, build: passed. Tests: validation 7/7, API 41/41 (real PostgreSQL; cross-user isolation, expired/revoked/garbage sessions, replayed cookies, CSRF, one-time reset token incl. concurrent use, enumeration-safe responses, rate limit 429, deletion and purge, audit contains no PII, route inventory proves default-deny), web 13/13. A real bug found by tests and fixed: health routes were blocked by default-deny; empty optional name blocked sign-up.

**Known limitations.** Rate limiter is in-memory (single instance). No real email provider (D-10). Sign-up reveals whether an email exists (D-09, open). Cross-user tests for resource families begin in M03 (only the user resource exists). Web UI not exercised in a real browser yet; no Playwright E2E until M07. Tests now require `TEST_DATABASE_URL`.

## M03 report (complete — verified locally)

**Implemented.** Decision spaces (title, description, category, status lifecycle DRAFT→ACTIVE→ARCHIVED with restore, soft delete with recovery, target/review dates), options and factors (add, edit, reorder, archive/delete) with optimistic concurrency, cursor-paginated list (Active / Archived / Recently deleted), activation gate (needs two options). Web: dashboard (empty, loading, error, load-more states), new-decision flow with editable starter options, workspace with the desktop three-area layout (outline / canvas / inspector) and a mobile layout (tabs plus bottom-sheet editor), truthful save indicator ("Saved" only after server confirmation), conflict notice that preserves typed input, offline banner, confirm dialogs that state consequences. Dev-only seed (demo account + sample decision; refuses production or non-local databases).

**Migration.** `20261216072920_decision_workspace` (decision_spaces, decision_options, decision_factors + enums), applied to a real PostgreSQL.

**API.** `GET/POST /decisions`, `GET/PATCH/DELETE /decisions/:id`, `POST /decisions/:id/{activate,archive,restore}`, `POST /decisions/:id/options`, `POST .../options/reorder`, `PATCH/DELETE .../options/:optionId`, same for `/factors`.

**Executed results.** format, lint, typecheck, build passed. Tests: validation 7/7, API 60/60 (cross-user 404 on all 14 decision/option/factor routes, option reached through another of my decisions, malformed ids, stale-version and simultaneous-edit conflicts, limits, lifecycle, retention purge, account purge cascade, pagination without duplicates), web 27/27. Tests found two real bugs, fixed: a soft-deleted decision was still readable by id; sign-up with a blank optional name (M02). Smoke test over real HTTP against the running dev API: login as the demo user and list decisions worked.

**Known limitations.** UI not exercised in a real browser (Playwright arrives in M07); layout breakpoints verified only through the component tests’ viewport stubs. Reordering uses up/down buttons (accessible) rather than drag-and-drop. `selectedOptionId` is validated in M09 when outcomes exist. Dashboard has no search.

## M04 report (complete — verified locally)

**Implemented.** Versioned, immutable template registry (`career-v1`, `education-v1`, `purchase-v1`, `custom-v1`, each 1.0.0) in `@whatif/contracts`; the template version is pinned to a decision at creation and its variables are copied into the decision, so later template versions never alter existing decisions. Typed variables (money, decimal, integer, percent, boolean, date, text) with units, bounds, required flag and per-option scope; assumptions with provenance (confirmed / estimate / assumption / unknown, source, notes). Unknown has no value and is enforced distinct from zero in the API _and_ by a database CHECK. Baseline and scenario-aware resolution (pure function, unit tested; scenario rows arrive in M06). Calculation readiness: missing / unknown / invalid inputs, per-template cross-field rules (error or warning), currency, option count. Web: new-decision options come from the template; workspace **Assumptions** tab with grouped input forms (units, help, required marks, status selector, source & notes), a readiness card in words, currency picker, per-option editors, input inspector (edit label/help/unit/limits/required, remove) and add-your-own-input form. Drafts live in local state so validation, conflict and network errors never discard typing.

**Migration.** `20261216074330_inputs_templates` (decision_variables, decision_assumptions + enums; partial unique index for one baseline value per variable/option; CHECK that UNKNOWN ⇔ no value). Applied to dev and test databases; `prisma migrate diff` reports no drift.

**API.** `GET /templates`, `GET /templates/:id`, `GET /templates/:id/versions/:version`; `GET/POST /decisions/:id/variables`, `PATCH/DELETE .../variables/:variableId`, `POST .../currency`; `GET/PUT /decisions/:id/assumptions` (bulk, all-or-nothing), `DELETE .../assumptions/:assumptionId?version=`; `GET .../readiness`.

**Executed results.** format, lint, typecheck, build passed. Tests: contracts 6/6 (digest test fails if a published template version is edited), validation 14/14 (decimal comparison, bounds, unknown/value rules), API 98/98 (validation with field errors, all-or-nothing writes, unknown vs zero incl. the DB constraint, stale/missing expectedVersion conflicts, two simultaneous first writes → exactly one wins, per-option values, archived-option exclusion, cross-user 404 on all 9 inputs routes with data unchanged, archived read-only, audit trail carries no values, readiness rules per template), web 35/35. Smoke test over real HTTP against the running dev API: login, `/templates`, and readiness for the seeded decision (7 required inputs, 0 provided).

**Known limitations.** No standalone Templates page (templates drive the new-decision flow and API only). No browser/E2E run yet. Scenario overrides are resolved by tested code but there are no scenarios until M06 (the `scenario_id` foreign key is added then). Template rules compare two inputs only; no formula language. Variables for custom decisions are user-defined; no AI suggestions (M10). Decisions created before M04 are pinned to their category’s current template the first time their inputs are opened (D-21).

## Blockers

None for M02. (Docker Desktop still absent; use `DATABASE_URL` pointing at any PostgreSQL.)

## Known deviations

- Prisma pinned to 6.x rather than 7 (7 requires driver adapters and a new config file; revisit later).
- OpenAPI (`@nestjs/swagger`) is not added yet; planned when API surface exists (M02/M03).
