# Development Guide

Status: commands below exist as of M01; DB commands not yet verified on a live database (see IMPLEMENTATION_STATUS).

## Prerequisites

- Node.js LTS (pinned in `.nvmrc` at M01), Corepack enabled (`corepack enable`)
- Yarn Berry via Corepack (`packageManager` field). **Never use `npm`.**
- Docker with a running daemon for `yarn db:up` (Postgres on host port 5433), or any PostgreSQL URL in `DATABASE_URL`

## Commands (target)

```
yarn install --immutable
yarn dev            # web + api
yarn build
yarn lint
yarn typecheck
yarn test
yarn test:e2e
yarn db:migrate
yarn db:seed
```

## Environment

Copy `.env.example` to `.env` (never commit `.env`). `AI_ENABLED=false` and no API keys are needed. To try AI locally, set `AI_ENABLED=true`, `AI_PROVIDER_BASE_URL` (e.g. a local OpenAI-compatible server such as `http://localhost:11434/v1`) and `AI_PROVIDER_MODEL`; then switch on “Allow AI assistance” in Settings. Optional: `AI_PROVIDER_API_KEY`, `AI_TIMEOUT_MS`, `AI_DAILY_REQUEST_CAP`. Plans and limits: `DEFAULT_PLAN=beta` (default, everything on) or `free` (enforces the free limits). Exports: `EXPORT_TTL_HOURS`, `EXPORTS_PER_HOUR`. Analytics: `ANALYTICS_ENABLED=true` needs `ANALYTICS_SALT` (16+ chars). `BILLING_ENABLED=true` is refused until a provider adapter exists.

## Observed environment (2026-12-16)

Node v24.22.1, Corepack 0.36.0, global Yarn 1.22.22 (Corepack will supply Berry per project), Docker 29.9.3, Git 2.50.0.

## Notes

- Workspace packages build to `dist/` (CJS) for the API; the web app aliases them to source. `yarn build:packages` runs automatically before `typecheck`, `test` and `build`.
- Yarn disables dependency install scripts by default here; packages that need them (esbuild, swc, prisma) are allowlisted in the root `package.json` `dependenciesMeta`.

## Local database (Docker)

```
yarn db:up                       # starts Postgres on host port 5433 (container whatif-postgres)
yarn db:migrate && yarn db:seed  # dev database "whatif"
docker exec whatif-postgres psql -U whatif -d whatif -c "CREATE DATABASE whatif_test"
DATABASE_URL=<whatif_test url> yarn db:migrate   # once, for the test database
```

Run API tests with `TEST_DATABASE_URL` set to the `whatif_test` URL (see `.env.example`).

## Demo data (development only)

`yarn db:seed` **empties every table** of the local database (except the migration history) and then builds a demo workspace through the real API, so every saved calculation comes from the real engine: `demo@whatif.local` (password `local-demo-password`, override with `SEED_DEMO_PASSWORD`) with four decisions — a career decision (3 options, 3 scenarios, all calculated), a decided education decision (outcome, next steps, a review), a purchase decision with a stress scenario, and an empty draft. Run `yarn build` first (the seed uses the built API). It refuses to run when `NODE_ENV=production` or the database host is not local. Everyone is signed out afterwards.
