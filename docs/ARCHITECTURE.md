# Architecture (working summary)

Authoritative detail lives in the master spec. This file records what is actually built and is updated per milestone.

## Target shape

Yarn (Berry) workspaces monorepo:

```
apps/web            React + Vite + TS, Tailwind, React Router, TanStack Query, RHF + Zod, ECharts, Framer Motion
apps/api            NestJS REST under /api/v1, Prisma, PostgreSQL
packages/decision-engine   Pure TS, no framework/DB/browser deps; sole source of numerical results
packages/contracts         API DTO types shared by web and api
packages/validation        Zod schemas shared by web and api
packages/config            Shared tsconfig / eslint / prettier
prisma/             schema + committed migrations
docs/  e2e/  scripts/
```

## Rules that shape the code

- The engine is pure and deterministic; every official number comes from it, on the server. The frontend only renders API results.
- Every simulation writes an immutable snapshot (model id/version, engine version, canonical input, input hash, output) in one transaction. Edits never touch old snapshots.
- Ownership is enforced in service/repository queries (every query scoped by user id), not only guards.
- Money: decimal strings over the wire, decimal-safe math in the engine, explicit currency and units; mixed currencies rejected.
- Unknown is never zero.
- Templates are versioned, immutable, and pinned to a decision at creation.
- No sensitive decision data in localStorage; server is the source of truth.

## AI (optional, off by default)

`AI_ENABLED=false` by default. `apps/api/src/modules/ai`: `AiProvider` seam (`complete({system,user,signal}) → text`), a disabled provider and an OpenAI-compatible adapter, prompts (`ai.prompts.ts`), grounding filter (`ai.grounding.ts`) and `AiService`, which admits a call only if the server switch, the user's consent (`User.aiAssistanceEnabled`) and the daily cap (`ai_usage_events`) allow it, validates provider output with strict schemas from `@whatif/validation`, and returns drafts only. The AI never writes; deterministic engine numbers are the only numbers. The deterministic explanation in the snapshot remains the default; the AI reading is an additional, labelled draft. No key, no paid call, no workflow depends on AI.

## Exports, entitlements, billing, analytics (M11)

`modules/exports` generates CSV/PDF on request into `export_files` (owner-scoped, random id, expiring). `modules/entitlements` is the only place that decides what an account may do (`EntitlementsService.requireFeature/requireDecisionRoom/requireScenarioRoom`); plans are server config and `DEFAULT_PLAN` selects the baseline. `BillingService.applyEvent` is the only way grants are created and is driven by normalised events from a future `BillingProvider`; no route creates grants. `modules/analytics` is an interceptor writing pseudonymous, whitelisted events when enabled.

## Current state (M11)

M07 plus `modules/journal` (outcome, actions, append-only reviews) and the web `features/journal` (Decide tab). Sensitivity (M08) is a pure engine module (`sensitivity.ts`) exposed read-only through the simulations module; snapshots carry input provenance in their context.

## M07 detail

M06 plus the **Results** tab (`features/results`). `metrics.ts` is the only place that reads model result shapes on the client (pure, unit-tested; unknown models → no view). `ResultsPanel` fetches the latest results of the baseline and each active scenario, applies the comparison rule (`blockers`), and renders chart (`EChart.tsx`, lazy), summary and table from the same data. End-to-end tests live in `e2e/` and run against their own servers (`playwright.config.ts`).

## M06 detail

M05 plus **scenarios** (`modules/scenarios`, `features/scenarios`). Baseline rows have `scenario_id = null`; a scenario owns only override rows (partial unique index: one per scenario/input/option). `InputsService` takes an optional scenario id and returns baseline + that scenario’s overrides; `resolveAssumptions(rows, scenarioId)` (pure) applies the override-beats-baseline rule, including override-to-UNKNOWN. `SimulationsService` shares one `load` + `assemble` path between calculating and the staleness check, both inside a repeatable-read transaction. Web query keys: the scenario assumptions/readiness keys extend the baseline keys, so a baseline write invalidates every scenario’s view; the selected scenario lives in the URL (`?scenario=`).

## M05 detail

M04 plus the **decision engine** (`packages/decision-engine`): pure, deterministic models behind a registry (`runModel({modelId, modelVersion, input, calculatedAt})` returns validated input, hash, result, warnings, units and explanation). `modules/simulations` maps a decision's resolved assumptions to model inputs (`model-inputs.ts` is the only place that knows both vocabularies), checks readiness, runs the models and stores immutable `scenario_snapshots` in one repeatable-read transaction. The engine never sees the database; the API never does arithmetic on money.

M04 detail:

M03 plus **templates and inputs**. Templates are published, frozen TypeScript data in `@whatif/contracts` (`templates/`); a registry resolves `id@version`, and a digest test fails if a published version is edited (add a new version instead). On decision creation the server pins `templateId`/`templateVersion`, seeds options and copies the template’s variables into `decision_variables`, so decisions are independent of later template changes. `modules/inputs` (variables, bulk assumption writes, readiness) and `modules/templates` (read-only registry). Value parsing and bounds live in `@whatif/validation` (decimal-string comparison, no floats); readiness and baseline/scenario resolution are pure functions in `apps/api/src/modules/inputs`. Web: `features/inputs` (Assumptions panel, value editor with local drafts, readiness card, variable forms).

M03 detail: M02 plus the decisions module: owner-scoped service (every query filters `ownerUserId`; foreign ids return 404 so existence is never revealed), optimistic concurrency via `version`, soft delete + retention purge, audit events. Web: feature folders `auth`, `settings`, `decisions` (dashboard, new-decision flow, workspace with inspector forms); all writes go through `useDecisionWrite`, which updates the cache only from the server response. No variables, scenarios or calculations yet.
