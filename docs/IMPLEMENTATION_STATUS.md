# Implementation Status

Last updated: 2026-12-16. Never mark a milestone complete without executed evidence.
Legend: `pending` · `in progress` · `blocked` · `complete`

| Milestone                                     | Status           | Tests                                                                      | Notes                                                                         |
| --------------------------------------------- | ---------------- | -------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| M00 Repository discovery & product setup      | complete         | n/a (docs only)                                                            | See report below                                                              |
| M01 Monorepo foundation                       | complete (local) | engine 1, validation 2, api 6, web 4 — all passed, 0 skipped               | CI workflow written but not yet run on a remote                               |
| M02 Identity, security & account settings     | complete (local) | engine 1, validation 7, api 41, web 13 — all passed                        | See M02 report; browser smoke test not done                                   |
| M03 Core decision workspace                   | complete (local) | engine 1, validation 7, api 60, web 27 — all passed                        | See M03 report; no browser/E2E run yet                                        |
| M04 Variables, assumptions & templates        | complete (local) | contracts 6, validation 14, api 98, web 35, engine 1 — all passed          | See M04 report; no browser/E2E run yet                                        |
| M05 Decision engine v1                        | complete (local) | engine 36, contracts 6, validation 14, api 117, web 35 — all passed        | See M05 report; no UI for results yet (M07)                                   |
| M06 Scenario management                       | complete (local) | contracts 6, validation 14, engine 36, api 136, web 45 — all passed        | See M06 report; UI never run in a real browser                                |
| M07 Visual workspace & comparison             | complete (local) | contracts 6, validation 14, engine 36, api 136, web 53, e2e 1 — all passed | First end-to-end slice verified in real Edge; autosave not built (see report) |
| M07.5 Product validation & calculation review | pending          | —                                                                          | Not defined in the supplied spec — see DECISIONS D-01                         |
| M08 Sensitivity & explanation                 | complete (local) | engine 45, contracts 6, validation 14, api 143, web 56, e2e 1 — all passed | Supported models only; not run in other browsers                              |
| M09 Outcomes, actions & reviews               | pending          | —                                                                          |                                                                               |
| M10 Optional AI assistance                    | pending          | —                                                                          | Adapter only; `AI_ENABLED=false`                                              |
| M11 Exports, entitlements & monetization      | pending          | —                                                                          | Payments stay disabled                                                        |
| M12 Hardening, beta & release                 | pending          | —                                                                          |                                                                               |

## Current milestone

M00–M08 complete (locally verified). M07.5 is undefined in the spec provided (D-01). M09 (outcomes, actions and reviews) is next.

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

## M05 report (complete — verified locally)

**Implemented.** `@whatif/decision-engine` (pure TypeScript; only dependencies are `decimal.js` and `zod`; ESLint forbids framework, DB, browser and Node-builtin imports): model registry resolving exact `id@version` (no "latest" fallback), generic model contract, decimal-safe money helpers on an isolated Decimal constructor, canonical JSON + a pure SHA-256 (so hashing is identical in Node and browsers), and three models — `career-cashflow@1`, `education-cost@1`, `purchase-cost@1` (loan amortisation, total cost of ownership). Each model validates strictly (unknown fields and floats rejected), returns warnings with severities, units and a formula explanation (formulas, assumptions, limitations). API: `POST /decisions/:id/simulations` runs the models bound to the decision's pinned template and stores one immutable snapshot per result; `GET /decisions/:id/snapshots[?runId=]`, `GET /decisions/:id/snapshots/:snapshotId`. Templates `career-v1@1.1.0` and `education-v1@1.1.0` were added (D-28); purchase stays 1.0.0.

**Migration.** `20261216082053_calculation_snapshots` (`scenario_snapshots` + a trigger that rejects any UPDATE). Applied to dev and test databases; no drift.

**Executed results.** format, lint, typecheck, build passed. Tests: engine 36/36 — golden fixtures I computed by hand (career gap/transition scenario; 12% growth gives exactly +12% after 12 months; education economic cost 34 500 vs cash requirement 10 500 and break-even month 30; loan 10 000 @ 6 % × 12 → 860.66 and 100 000 @ 5 % × 30 y → 536.82, both matching standard amortisation tables), SHA-256 vs Node's implementation across 200 lengths, canonical-hash key-order independence, missing-vs-zero behaviour, boundary cases (zero interest, down payment = price, gap = horizon, negative growth, 15-digit amounts, 0-month study), seeded property tests (running-sum identity, principal fully repaid, monotonicity); API 117/117 including 19 simulation tests (immutability enforced by the database, recalculation creates new snapshots and leaves old ones byte-identical, identical input → identical hash, NOT_READY / unknown handling, mixed currency refused, engine input errors reported per option with nothing stored, cross-user 404 on all 3 routes, audit trail without values, cascade on purge). Smoke test over HTTP against the running dev API: create a purchase decision, fill inputs, calculate (payment 354.56 matched an independent calculation), then deleted it.

**Known limitations.** No UI to run a calculation or view results yet (visual workspace, charts and comparison are M07). `weighted-scoring` for custom decisions is not implemented — it needs per-option factor scores the product does not capture yet (D-30); custom decisions return `NO_MODEL`. The simulation endpoint has no per-user rate limit or timeout (calculations are millisecond-scale and size-bounded by input limits; revisit in M12). The concurrent-edit test is a stress/smoke check; the guarantee itself is asserted deterministically (the run uses one repeatable-read transaction — the guard test fails if that changes). Scenario overrides still arrive in M06, so snapshots are baseline-only (`scenario_id` is null).

## M06 report (complete — verified locally)

**Implemented.** Scenarios per decision. The baseline is implicit (rows with no scenario); a scenario stores only its **overrides** and inherits every other value from the baseline, so later baseline edits flow into all scenarios that did not override that value (stated in the UI). No scenario-to-scenario inheritance. Create, rename, duplicate (copies the source’s current overrides; distinct id; no snapshot or calculation identity copied; `copiedFromScenarioId` is informational only), archive / restore (archived = read-only), permanent delete (cascades overrides and the scenario’s snapshots, never the baseline), and **reset** (to baseline, or to a copy of another scenario) with a dry run that lists exactly which overrides would be replaced. Override semantics: an override to UNKNOWN beats the baseline number. Scenario values are read and written through the same assumption endpoints with a `scenarios/:sid` prefix; reverting an override deletes its row. Calculations run per scenario (`POST /decisions/:id/scenarios/:sid/simulations`) inside one repeatable-read transaction, store `scenarioId` and the scenario name in the snapshot, and a failed recalculation stores nothing. **Staleness:** `GET …/results` (baseline) and `GET …/scenarios/:sid/results` return the latest successful run plus `stale` / `staleReason` (`INPUTS_CHANGED`, `INPUTS_INCOMPLETE`, `MODEL_CHANGED`), decided by re-assembling the inputs and comparing input hashes per option under the same model versions. Web: scenario selector (kept in the URL as `?scenario=`), New / Rename / Duplicate / Reset… / Archive / Restore / Delete…, per-value “From the baseline” / “Changed in …” labels with “Revert to baseline”, and a Calculation card (Not calculated yet / Up to date / Out of date, in words; last numbers stay visible, labelled, when out of date or when a recalculation fails).

**Migration.** `20261216083302_scenarios` (`scenarios` table, `ScenarioStatus`, foreign keys from assumptions and snapshots with cascade, and a partial unique index so a scenario has at most one override per input/option). Applied to dev and test databases; `prisma migrate diff` reports no drift.

**APIs.** `GET|POST /decisions/:id/scenarios`; `GET|PATCH|DELETE …/:sid` (version required for PATCH and DELETE); `POST …/:sid/duplicate|reset|archive|restore`; `GET|PUT …/:sid/assumptions`; `DELETE …/:sid/assumptions/:assumptionId?version=`; `GET …/:sid/readiness`; `POST …/:sid/simulations`; `GET …/:sid/results`; `GET …/:sid/snapshots`; `GET /decisions/:id/results`.

**Executed results.** format, lint, typecheck, build passed. Tests: contracts 6/6, validation 14/14, engine 36/36, api 136/136 (19 new in `scenarios.test.ts`: isolation of A, B and baseline with different calculated numbers; inheritance of later baseline edits; UNKNOWN override blocks only its scenario; revert; override version conflicts; duplicate independence; reset dry run, real reset, reset from another scenario, self-reset refused; archive read-only and restore; delete cascades; owner and cross-decision 404 on every route; staleness for never calculated / edited scenario / inherited vs overridden baseline edit; failed recalculation keeps the previous snapshot; one consistent input version per run), web 45/45 (10 new).

**Known limitations.** Results are shown as a plain table of headline numbers; charts, accessible chart tables and side-by-side comparison are M07. Scenario names may repeat. At most 20 active scenarios per decision. The currency picker is baseline-only (one currency per decision, D-19). Reset previews and the real reset are two requests; values edited in between are replaced silently (the version check covers the scenario row, not individual values). Concurrent edits to the same scenario’s overrides are caught per value; two simultaneous _different_ resets resolve by scenario version. Not exercised in a real browser.

## M07 report (complete — verified locally)

**Implemented.** A **Results** tab in the workspace: choose which of the baseline and the scenarios to compare (only calculated ones can be picked; the others say “not calculated” and offer a Calculate button), choose a metric, and see a chart, a one-sentence text summary computed from the numbers, the currency and horizon, and a table of exactly the same numbers (open by default). Timeline metric: cumulative cash flow (career), cumulative net difference versus continuing to work (education), cumulative cost per path (purchase) — ECharts line chart, colour per option and line style per baseline/scenario so colour is never the only cue, reduced-motion respected. Headline metrics (ending cash flow, totals, costs, break-even, funding gap, average monthly cost…): grouped bar chart plus table. “How these numbers are made” shows the model’s formulas, assumptions and limits. States: loading, error with retry, never calculated, partial (some scenarios not calculated), out of date (named, numbers kept and labelled), blocked, and custom decisions (no model, says so). **Comparison rule (documented, D-36):** results are compared only with the same currency and the same projection horizon; otherwise the comparison is blocked with the reason — nothing is converted or truncated. Unknown models yield no view rather than a guess. The desktop three-area workspace and the mobile layout (tabs scroll, inspector as a bottom sheet) from M03–M06 carry the new tab; the chart is full-width on mobile and the table scrolls inside its own box. **E2E:** Playwright (`yarn test:e2e`) starts its own API (port 3100) and web server (5174) against the disposable test database, using the system Edge (no browser download).

**Dependencies added.** `echarts` (the mandated chart library; loaded on demand, tree-shaken modules) and `@playwright/test` (dev; the spec requires an E2E suite).

**Executed results.** format, lint, typecheck, build passed. Tests: contracts 6/6, validation 14/14, engine 36/36, api 136/136, web 53/53 (8 new: metric extraction, comparison blockers, formatting, results states, chart + table + summary, scenario comparison, out-of-date flag, horizon block), **e2e 1/1 in real Microsoft Edge**, run three times in a row after fixing a test race: register → onboarding → create career decision → enter required assumptions through the UI → two scenarios (pay rise 5,000, pay cut 2,000) → calculate all three → compare (asserts 6,000.00 / 18,000.00 / 0.00 USD) → reload and see the same results → edit a baseline value (results labelled out of date) → recalculate → the earlier snapshot fetched through the API is byte-for-byte identical and a new one was added → phone-sized viewport with no horizontal page overflow. Screenshots reviewed (desktop and mobile).

**Known limitations / deviations.** (1) **Not autosave:** each value has an explicit Save button with a truthful “Saved / Saving / Couldn’t save” indicator (server-confirmed); a true debounced autosave was not built — it needs a decision on conflict behaviour while typing. (2) Within one decision all money uses one currency, so the currency block can only trigger on stored results from before a currency change; it is unit-tested, not reachable in the E2E. (3) The chart is canvas; its accessible equivalent is the summary + table (no per-point keyboard navigation). (4) Custom decisions still have no calculation model (D-30 open), so the Results tab explains that instead of charting. (5) The chart legend scrolls when many series are shown; the table is the complete view. (6) The inspector sheet stays open if the window is resized from desktop to phone width mid-session (a fresh load at phone width starts closed). (7) E2E covers Career only; one template end-to-end matches the “Alpha” definition. (8) Bundle: the echarts chunk is lazy-loaded but large; revisit in M12. (9) Not run in Firefox/Safari.

## M08 report (complete — verified locally)

**Implemented.** Engine (`sensitivity.ts`, pure): one-variable-at-a-time **sweep** over a user range (3–21 values) and **ranking** (every provided input moved by −p% / +p%, 1–50%), for the three models. Only continuous inputs (amounts, rates) can be varied; structural ones (months, counts) cannot. Values that make the input invalid are reported per point with the model’s own message, never invented. Output states which input changed and lists every other input held constant; ranking uses a documented method string and flags a swing ≥ 25% of the base result as **high impact**; inputs whose value is 0 are listed as skipped (a percentage of 0 is 0). Ties keep model order, so output is reproducible. No probabilities anywhere. API: `GET /decisions/:id/sensitivity/options[?scenarioId]` and `POST /decisions/:id/sensitivity` (read-only, nothing stored, same readiness rules and one consistent read as a calculation, works on the baseline or a scenario). **Provenance:** every snapshot now records, per engine input, the template input, how sure the user was, source and notes, and whether a scenario overrode it, as they were at calculation time (older snapshots show an empty list and say so). Web: “What matters most” card in the Results tab (scenario, option, result to watch, ranking or one-input exploration, chart + table + plain-language high-impact note, “not a forecast” statement) and “Inputs and where they came from” inspector next to the existing formulas panel.

**Executed results.** format, lint, typecheck, build passed. Tests: engine 45/45 (9 new: hand-computed sweep and ranking values — e.g. ending cash flow 6 × (3000 − expenses) gives 7,200 / 6,000 / 4,800 and swings 3,600 / 2,400 / 0; monotonicity; reproducibility; invalid tested value reported; every refusal path), contracts 6/6, validation 14/14, api 143/143 (7 new: options, ranking, sweep, scenario overrides used, refusals, not-ready/owner 404, provenance recorded and immutable), web 56/56 (3 new), e2e 1/1 in Edge (now also runs the ranking).

**Known limitations.** Inputs that are not provided cannot be varied (they are not listed). Ranking moves each input relative to its own value, so inputs of very different size are compared by percentage, not by absolute amount. Structural inputs such as the horizon are not swept. No two-variable or scenario-sweep analysis. The results are not saved or shareable yet. Plain-language explanations are templated text from the model, not AI (AI is optional and arrives as M10 with a switch that is off).

## Blockers

## Blockers

None for M02. (Docker Desktop still absent; use `DATABASE_URL` pointing at any PostgreSQL.)

## Known deviations

- Prisma pinned to 6.x rather than 7 (7 requires driver adapters and a new config file; revisit later).
- OpenAPI (`@nestjs/swagger`) is not added yet; planned when API surface exists (M02/M03).
