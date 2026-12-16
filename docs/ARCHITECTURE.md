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

`AI_ENABLED=false`. A provider-independent adapter interface (`generateStructuredDraft`, `generateExplanation`, `healthCheck`) is added in M10 with no bundled provider. Explanations ship as deterministic templates built from snapshot facts. No key, no paid call, no workflow depends on AI.

## Current state (M03)

M02 plus the decisions module: owner-scoped service (every query filters `ownerUserId`; foreign ids return 404 so existence is never revealed), optimistic concurrency via `version`, soft delete + retention purge, audit events. Web: feature folders `auth`, `settings`, `decisions` (dashboard, new-decision flow, workspace with inspector forms); all writes go through `useDecisionWrite`, which updates the cache only from the server response. No variables, scenarios or calculations yet.
