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

## Results to date (M01)

engine 1/1, validation 2/2, api 6/6 with `TEST_DATABASE_URL` set (without it the real-database health test is skipped), web 4/4.
