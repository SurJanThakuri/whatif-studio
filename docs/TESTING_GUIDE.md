# Testing Guide

Tooling: Vitest (unit/integration/components), Supertest (API), Playwright (E2E), axe-core (accessibility).

## Layers

1. **Unit** — engine formulas, validation schemas, mappers.
2. **Integration** — Nest services against a disposable Postgres: transactions, ownership, snapshot immutability, error format, migrations.
3. **API** — Supertest; auth, cross-user denial (every resource family), validation.
4. **Engine** — golden fixtures per model+version, boundary (zero/negative/huge/fractional/missing/unknown), determinism, hash canonicalization, currency/unit rejection, monotonicity property tests, regression fixtures.
5. **Frontend** — component tests for logic-bearing UI; states: loading, empty, error, offline, stale.
6. **E2E critical journey** — create career decision → options Stay/Transition → assumptions → two independent scenarios → simulate → compare → edit & recalc → old snapshot unchanged → record outcome → reload and verify persistence.

## Rules

- A test counts only if it was executed; record real results in `IMPLEMENTATION_STATUS.md`.
- Skipped, flaky or failing required tests block milestone completion.
- Mocks only in isolated tests, never in place of required functionality.
- Every fixed defect gets a regression test.

## Running API integration tests

They need a real PostgreSQL and fail loudly without one: set `TEST_DATABASE_URL` (a disposable database; run `yarn db:migrate` against it first, with `DATABASE_URL` pointing at it).

## End-to-end tests

`yarn build` first, then `yarn test:e2e` (needs the Docker database up and migrated; uses `TEST_DATABASE_URL`). Playwright starts the API on :3100 and the web app on :5174 itself and uses the system Microsoft Edge (set `E2E_BROWSER=chromium` and run `yarn playwright install chromium` to use Playwright's own). Set `E2E_SHOTS=<existing dir>` to keep screenshots. Each run registers a fresh user, so data accumulates in the test database only.

## Results to date (M12)

engine 45/45, contracts 6/6, validation 14/14, api 206/206, web 73/73, e2e 2/2.

Accessibility: `e2e/accessibility.spec.ts` runs axe-core (WCAG 2.0/2.1 A+AA) on the main screens. Automated checks find only part of real problems; manual keyboard and screen-reader testing is still required (release checklist #5). Colour transitions can cause transient contrast findings, so the audit waits for the page to settle before sampling.

Plan limits are tested by starting a second app with `DEFAULT_PLAN=free` (`startTestApp` overrides); billing is tested by calling `BillingService.applyEvent` with synthetic events because no provider exists.

AI tests (`apps/api/test/ai.test.ts`) run the real HTTP adapter against a local fake server on 127.0.0.1; no real provider or key is ever contacted. Compare row counts per user (not global) so parallel test files cannot interfere.

Scenario tests (`apps/api/test/scenarios.test.ts`) assert isolation by comparing calculated numbers across A, B and the baseline, not just stored rows.

Engine golden fixtures are hand-computed (see comments in `packages/decision-engine/src/models/models.test.ts`) and two are anchored to published amortisation values. A changed golden value is a behaviour change: review it, do not just update it. When a model's behaviour must change, add a new model version rather than editing `@1`.

Published templates are guarded by a digest test (`packages/contracts/src/templates/templates.test.ts`): if it fails, you edited a published version — revert and add a new version.

Owner-isolation pattern: for every resource family add a test where a second user calls every route and expects 404 with the owner’s data unchanged (see `apps/api/test/decisions.test.ts`).
