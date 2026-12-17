# WhatIf Studio

A personal decision workspace for career, education and major-purchase choices. Define your options, state your assumptions, compare independent scenarios side by side, and learn from the outcome — with every number produced by a transparent, deterministic calculation engine rather than a black box.

> Results are projections based on the numbers you enter. They are not predictions, guarantees, or personalised financial, legal or medical advice.

## Features

- **Structured decisions** — decision spaces with options, factors, status lifecycle, archiving and soft delete.
- **Templates** — versioned, immutable templates for career, education, purchase and custom decisions. Template versions are pinned at creation, so later updates never alter existing decisions.
- **Assumptions with provenance** — typed variables (money, percent, integer, decimal, boolean, date, text) with units, bounds and a confidence label (`confirmed`, `estimate`, `assumption`, `unknown`). Unknown is never treated as zero.
- **Deterministic calculation engine** — pure TypeScript models (`career-cashflow`, `education-cost`, `purchase-cost`) with decimal-safe money math. Every calculation stores an immutable snapshot (model version, engine version, canonical input, input hash, output).
- **Scenarios** — override only what changes; everything else inherits from the baseline. Scenarios can be duplicated, reset, archived and recalculated, with staleness detected when inputs change.
- **Interactive Playground** — live what-if sliders, ranked scoreboard, ghosted chart comparison and "save as scenario".
- **Visual workspace** — decision canvas, navigator, inspector and side-by-side comparison view, plus an accessible chart table equivalent.
- **Sensitivity analysis** — one-variable sweeps and ranking of which inputs matter most, with input provenance recorded per snapshot.
- **Outcomes, actions and reviews** — record the choice you made (with its calculation basis), track next steps and write append-only reviews comparing projections with reality.
- **Optional AI assistance (off by default)** — draft suggestions and grounded explanations via any OpenAI-compatible provider. Requires both an operator switch and explicit user consent; AI output is always a draft and can never write data or introduce unsupported numbers.
- **Exports** — assumptions CSV, snapshots CSV, comparison CSV and summary PDF, owner-scoped, rate-limited and expiring.
- **Accounts & security** — Argon2-class password hashing, server-side sessions, CSRF protection, default-deny authorization, owner-scoped queries, plan entitlements, and optional privacy-friendly analytics.

## Architecture

Yarn (Berry) workspaces monorepo:

| Path                       | Description                                                                                              |
| -------------------------- | -------------------------------------------------------------------------------------------------------- |
| `apps/web`                 | React 19 + Vite + TypeScript, Tailwind CSS, React Router, TanStack Query, React Hook Form + Zod, ECharts |
| `apps/api`                 | NestJS REST API under `/api/v1`, Prisma, PostgreSQL                                                      |
| `packages/decision-engine` | Pure, deterministic TypeScript calculation models — the sole source of every official number             |
| `packages/contracts`       | Shared API DTO types and frozen decision templates                                                       |
| `packages/validation`      | Shared Zod schemas used by both web and API                                                              |
| `packages/config`          | Shared TypeScript configuration                                                                          |
| `prisma/`                  | Database schema, committed migrations and dev seed                                                       |
| `e2e/`                     | Playwright end-to-end and accessibility tests                                                            |
| `docs/`                    | Architecture, development, testing, operations, security and product docs                                |

Design rules: the engine is pure and deterministic and runs on the server; the frontend only renders API results. Snapshots are immutable (enforced by a database trigger). Ownership is enforced in queries, not just route guards. Money is passed as decimal strings and never handled as floating point.

## Tech stack

- **Runtime:** Node.js 24 (see `.nvmrc`), Yarn 4 via Corepack
- **Frontend:** React 19, Vite 7, Tailwind CSS 4, TanStack Query, ECharts 6
- **Backend:** NestJS 11, Prisma 6, PostgreSQL 17
- **Testing:** Vitest, Testing Library, Supertest, Playwright, axe-core
- **CI:** GitHub Actions (`.github/workflows/ci.yml`)

## Getting started

### Prerequisites

- Node.js 24 and Corepack enabled (`corepack enable`)
- Docker (for the local PostgreSQL container) or any PostgreSQL 17 instance
- Use **Yarn only** (never `npm`)

### Setup

```bash
yarn install --immutable

cp .env.example .env      # never commit .env

yarn db:up                # starts PostgreSQL on host port 5433 (Docker)
yarn db:migrate
yarn db:seed              # optional: local demo workspace (development only)

yarn dev                  # starts web (http://localhost:5173) and API (http://localhost:3000)
```

No secrets or API keys are required for local development. AI features are disabled by default (`AI_ENABLED=false`).

The seed script empties the local database and builds a demo workspace through the real API. Demo login: `demo@whatif.local` / `local-demo-password`. It refuses to run in production or against a non-local database.

### API tests database

API integration tests need a separate disposable database:

```bash
docker exec whatif-postgres psql -U whatif -d whatif -c "CREATE DATABASE whatif_test"
DATABASE_URL=postgresql://whatif:whatif_local_dev@localhost:5433/whatif_test?schema=public yarn db:migrate
```

`TEST_DATABASE_URL` in `.env` should point at `whatif_test`.

## Commands

| Command             | Purpose                                     |
| ------------------- | ------------------------------------------- |
| `yarn dev`          | Run web and API in development mode         |
| `yarn build`        | Build packages, API and web                 |
| `yarn typecheck`    | Type-check all workspaces                   |
| `yarn lint`         | ESLint across the repository                |
| `yarn format:check` | Prettier check (`yarn format` to fix)       |
| `yarn test`         | Unit + API integration tests                |
| `yarn test:e2e`     | Playwright end-to-end + accessibility tests |
| `yarn db:up`        | Start local PostgreSQL via Docker Compose   |
| `yarn db:migrate`   | Apply committed migrations                  |
| `yarn db:seed`      | Reset and seed the local demo workspace     |

## Configuration

All configuration lives in the root `.env` (see `.env.example` for the full annotated list). Highlights:

| Variable                                   | Purpose                                                                                                                                                        |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                             | PostgreSQL connection string                                                                                                                                   |
| `TEST_DATABASE_URL`                        | Disposable database for API integration tests                                                                                                                  |
| `WEB_ORIGIN`                               | Allowed CORS origin for the web app                                                                                                                            |
| `AI_ENABLED`                               | Server-side AI switch (default `false`). When enabled, also set `AI_PROVIDER_BASE_URL` and `AI_PROVIDER_MODEL` (OpenAI-compatible endpoint; HTTPS or loopback) |
| `DEFAULT_PLAN`                             | `beta` (default, everything enabled) or `free` (enforces plan limits)                                                                                          |
| `EMAIL_TRANSPORT`                          | `console` (development only), `memory`, `disabled`, or `smtp`                                                                                                  |
| `SIGNUP_MODE`                              | `open` or `verify` (production should use `verify` with a real SMTP provider)                                                                                  |
| `EXPORT_TTL_HOURS`, `EXPORTS_PER_HOUR`     | Export retention and rate limit                                                                                                                                |
| `BILLING_ENABLED`                          | Must stay `false` — no payment provider adapter is bundled                                                                                                     |
| `ANALYTICS_ENABLED`                        | Off by default; requires `ANALYTICS_SALT` (16+ characters)                                                                                                     |
| `VITE_OPERATOR_NAME`, `VITE_SUPPORT_EMAIL` | Operator contact shown on Privacy, Terms and Support pages                                                                                                     |

## Optional AI

AI assistance is provider-independent and off unless the operator sets `AI_ENABLED=true` **and** the user opts in from Settings. It supports any OpenAI-compatible chat-completions endpoint (for example a local model served at `http://localhost:11434/v1`). AI endpoints never write decision data; responses must pass strict schema validation, are returned as drafts, and explanations are checked against facts from the saved snapshot. No core workflow depends on AI.

## Project status

The core product (accounts, decision workspace, templates and assumptions, calculation engine, scenarios, comparison, sensitivity, journal, optional AI, exports, plans, hardening) is implemented and covered by unit, API, component and end-to-end tests. It has not yet been deployed to a production environment — see [`docs/OPERATIONS.md`](docs/OPERATIONS.md) and [`docs/RELEASE_CHECKLIST.md`](docs/RELEASE_CHECKLIST.md) for open operational and legal items.

## Documentation

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — architecture summary and milestone details
- [`docs/DEVELOPMENT_GUIDE.md`](docs/DEVELOPMENT_GUIDE.md) — environment, commands and demo data
- [`docs/TESTING_GUIDE.md`](docs/TESTING_GUIDE.md) — testing approach
- [`docs/SECURITY.md`](docs/SECURITY.md) — security controls and open items
- [`docs/DATA_HANDLING.md`](docs/DATA_HANDLING.md) — data handling and retention
- [`docs/OPERATIONS.md`](docs/OPERATIONS.md) — deployment, backups, monitoring and rollback
- [`docs/IMPLEMENTATION_STATUS.md`](docs/IMPLEMENTATION_STATUS.md) — current milestone status
- [`docs/WHATIF_STUDIO_MASTER_IMPLEMENTATION_SPEC.md`](docs/WHATIF_STUDIO_MASTER_IMPLEMENTATION_SPEC.md) — product specification
- [`CONTRIBUTING.md`](CONTRIBUTING.md) — contribution rules

## Deployment

The project is deployed on Vercel as two projects connected to this repository:

| Project                   | Root directory | Production URL                       |
| ------------------------- | -------------- | ------------------------------------ |
| `whatif-studio` (web)     | `apps/web`     | https://whatif-studio-nu.vercel.app  |
| `whatif-studio-api` (API) | `apps/api`     | https://whatif-studio-api.vercel.app |

- The web project serves the Vite build and rewrites `/api/*` to the API project, so the browser uses a single origin with cookies and CSRF protection intact.
- The API runs as a NestJS Vercel Function. Its PostgreSQL database is a free Neon database provisioned through the Vercel Marketplace (`whatif-db`).
- Configuration lives in each app's `vercel.json`. Both use Corepack to run Yarn 4 (`corepack yarn install --immutable`).
- Production API environment variables: `WEB_ORIGIN=https://whatif-studio-nu.vercel.app`, `EMAIL_TRANSPORT=disabled`, `TRUST_PROXY=true`, `AI_ENABLED=false`, `BILLING_ENABLED=false`, `DEFAULT_PLAN=beta`, `SIGNUP_MODE=open`. `DATABASE_URL` is provided by the Neon integration.
- Database migrations are applied from a machine with access to the database using the direct (unpooled) Neon connection string: `DATABASE_URL=<unpooled url> yarn workspace @whatif/api db:migrate`.
- Email features (verification, password reset) require configuring an SMTP provider and changing `EMAIL_TRANSPORT`; with `EMAIL_TRANSPORT=disabled` those emails are not delivered.

## Contributing

Use Yarn only, never commit secrets or `.env` files, and keep core flows independent of AI. Work through `docs/IMPLEMENTATION_STATUS.md` and record deviations in `docs/DECISIONS_AND_OPEN_QUESTIONS.md`. `main` is protected: changes go through pull requests and must pass CI.
