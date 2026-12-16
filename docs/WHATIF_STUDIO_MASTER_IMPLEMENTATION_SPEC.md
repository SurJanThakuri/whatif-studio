# WhatIf Studio — Master AI Implementation Specification
> This consolidated file is generated from the full documentation pack. The individual files remain the source structure for milestone-by-milestone execution.


---

# WhatIf Studio — Product & Engineering Documentation

**Purpose:** Authoritative implementation specification for an AI coding agent and the human product owner.

**Product:** WhatIf Studio  
**Category:** Personal Decision Intelligence  
**Positioning:** Your personal decision workspace. Explore possibilities, build scenarios, understand trade-offs, and learn from outcomes.

## How to use this repository

1. Read `AGENT_EXECUTION_GUIDE.md` before changing code.
2. Read `PRODUCT_REQUIREMENTS.md` and `ARCHITECTURE.md`.
3. Implement milestones in `MILESTONE_PLAN.md` order. Do not skip acceptance gates.
4. For each milestone, read its file in `milestones/`.
5. Treat `specifications/` as the detailed contract for domain behavior.
6. Treat `architecture/` as the technical design authority.
7. Record decisions and deviations in `DECISIONS_AND_OPEN_QUESTIONS.md`.

The agent must not claim a milestone is complete until its acceptance criteria and tests pass.

## Documentation map

| Document | Purpose |
|---|---|
| `AGENT_EXECUTION_GUIDE.md` | Rules for autonomous AI implementation, workflow, guardrails |
| `PRODUCT_REQUIREMENTS.md` | Product scope, personas, requirements, principles |
| `MILESTONE_PLAN.md` | Ordered delivery plan, dependencies and gates |
| `ARCHITECTURE.md` | System architecture and technology choices |
| `DATA_MODEL.md` | Entities, relationships, invariants and lifecycle |
| `API_SPECIFICATION.md` | HTTP API conventions and endpoint contracts |
| `UX_AND_USER_FLOWS.md` | Information architecture, screens, responsive behavior, journeys |
| `DECISION_ENGINE_SPEC.md` | Calculation engine contract, model families, numerical integrity |
| `TEMPLATE_SPECIFICATIONS.md` | Career, education, purchase and custom templates |
| `AI_ASSISTANT_SPEC.md` | Safe AI orchestration and structured extraction |
| `SECURITY_PRIVACY.md` | Threat model, privacy, authorization and data handling |
| `TESTING_STRATEGY.md` | Unit, integration, E2E, accessibility and acceptance testing |
| `DEPLOYMENT_OPERATIONS.md` | Environments, CI/CD, observability, backups and release |
| `MONETIZATION_ANALYTICS.md` | Pricing experiments, entitlements and product analytics |
| `EDGE_CASE_CATALOG.md` | Cross-cutting edge cases and expected behavior |
| `DECISIONS_AND_OPEN_QUESTIONS.md` | Assumptions requiring product-owner confirmation |
| `milestones/M00...M12` | Detailed milestone implementation tickets and exit criteria |

## Non-negotiable product principles

- WhatIf Studio is a decision exploration tool, not a fortune teller or an authority that decides for the user.
- Numerical outputs come from versioned deterministic calculation models, never from generated AI prose.
- User-confirmed inputs and assumptions must not be silently overwritten.
- Every result must be reproducible from a saved immutable input snapshot and model version.
- Unknown is not zero. Missing data must be represented explicitly.
- Every projection exposes assumptions, units, time horizon, and limitations.
- Private by default. Collect the minimum personal data required.
- Responsive web/PWA first. No separate native applications in the MVP.
- Build a narrow, complete vertical slice before expanding template coverage.


---

# AI Agent Execution Guide

## Mission

Build WhatIf Studio end-to-end as a production-minded responsive web application, following this documentation as the source of truth. Work in small, reviewable increments. The goal is a working product, not a large collection of unconnected screens or placeholder endpoints.

## Required working behavior

1. Inspect the existing repository before making changes. Preserve working conventions and avoid destructive rewrites.
2. If the repository is empty, scaffold the monorepo described in `ARCHITECTURE.md`.
3. Read all relevant documentation before implementing a feature.
4. Create or update `docs/IMPLEMENTATION_STATUS.md` at the start and after every milestone.
5. Maintain a task checklist with: pending, in progress, blocked, complete.
6. Implement one milestone at a time, in dependency order.
7. Run formatting, lint, typecheck, unit tests, integration tests and relevant E2E tests after each meaningful change.
8. Fix failures caused by the current change before proceeding.
9. Do not mark a milestone complete when a required test is skipped, flaky, or failing.
10. Do not silently alter requirements. Record proposed changes in `DECISIONS_AND_OPEN_QUESTIONS.md` and choose the safest compatible default.
11. Keep the application bootable at all times after the foundation milestone.
12. Prefer vertical slices that connect UI, API, persistence, calculations and tests.
13. Use realistic seed/demo data, never hardcode demo data into production behavior.
14. Do not leave dead buttons, fake save states, nonfunctional forms, placeholder chart values or TODO-only implementations in a milestone marked complete.
15. For external integrations, do not invent credentials. Provide documented environment variables and a local development fallback.

## Stack and coding constraints

- Monorepo: Yarn workspaces; use Yarn commands only. Do not use npm.
- Runtime: supported Node.js LTS, pin version in `.nvmrc` and `package.json`.
- Frontend: React, TypeScript, Vite, React Router, Tailwind CSS.
- Forms/validation: React Hook Form + Zod.
- Server state: TanStack Query.
- Backend: NestJS + TypeScript.
- Database: PostgreSQL + Prisma.
- Charts: ECharts (or another documented accessible chart library).
- Motion: Framer Motion, used sparingly and with reduced-motion support.
- Shared packages: decision engine, shared contracts, validation, configuration.
- Testing: Vitest, Supertest, Playwright, axe-core where applicable.
- API documentation: OpenAPI generated from NestJS.
- Package manager: Yarn Berry with a committed lockfile.
- TypeScript strict mode. Avoid `any`, unsafe casts, NodeJS namespace types, and duplicated contracts.
- Use decimal-safe arithmetic for money. Do not use binary floating point as the source of truth for currency totals.
- Use UTC timestamps in storage and render in the user's locale/timezone.
- All user-owned resources must be scoped by authenticated user ID in every query and mutation.

## Architecture rules

- The calculation engine is a pure TypeScript package. It must not import NestJS, Prisma, React, browser APIs, network clients or process-global state.
- The backend owns authentication, authorization, persistence, orchestration, billing entitlements and audit events.
- The frontend never calculates authoritative projections. It may calculate presentation-only values, such as slider labels, but all displayed decision results must come from the engine/API.
- Shared schemas/types are imported from workspace packages; do not hand-copy API types into the frontend.
- Every scenario calculation creates an immutable snapshot with model ID, model version, input payload, currency/unit metadata, calculation timestamp and output.
- Editing a scenario creates a new snapshot on the next calculation; it must not mutate prior snapshots.
- A scenario is not a decision option. Options represent alternatives; scenarios represent a set of assumptions applied to one or more options.
- Keep templates declarative where practical. Template-specific formulas live in the engine, not in UI components.

## UX rules

- Primary experience is a visual workspace, not a chat interface.
- Desktop: options/scenarios navigation on the left, analysis canvas in the center, editable inspector on the right.
- Mobile: compact header, horizontal scenario selection, main result visualization, bottom-sheet or dedicated editor, full-screen comparison where needed.
- Do not build a node-based programming environment.
- Every chart must have an accessible title, summary, textual explanation and tabular alternative.
- Use clear empty, loading, success, error, offline and permission-denied states.
- Destructive actions require confirmation and explain consequences.
- Autosave must show truthful states: saving, saved, offline/failed. Never show “saved” before server confirmation.
- Preserve user input after validation and network failures.

## AI-specific safety

- AI may propose options, variables, questions, summaries and explanations.
- AI must not invent confirmed facts, silently set numeric values, silently change a user-confirmed assumption, or calculate official results.
- AI-generated proposals remain drafts until explicitly accepted.
- Clearly label user input, AI suggestion, estimate, assumption and unknown.
- Do not send personal data to an AI provider unless the user has enabled the feature and the data minimization policy permits it.
- Never present scenario output as guaranteed future outcome or personalized financial advice.
- Provide a no-AI path for all core product workflows.

## Definition of done for every feature

- Requirements are implemented and traceable to this documentation.
- Authorization and validation are implemented server-side.
- UI includes loading, empty, success and error states.
- Responsive behavior is checked at narrow mobile, tablet and desktop widths.
- Keyboard and screen-reader basics are addressed.
- Unit/integration/E2E tests are added at the appropriate level.
- No console errors, unhandled promise rejections or known critical accessibility failures.
- Documentation and implementation status are updated.
- No secrets, credentials, real user data or local environment files are committed.

## Milestone completion report

For each milestone, report:
- Delivered functionality.
- Main files/packages changed.
- Database migrations.
- API endpoints added/changed.
- Tests executed and results.
- Known limitations and deferred items.
- Manual verification steps.
- Whether acceptance criteria passed.
- Next milestone readiness.

## When blocked

Do not fabricate missing product decisions or credentials. Use documented defaults when safe. If a decision changes data architecture, security, legal exposure, monetization, or irreversible user behavior, stop and ask the product owner with a concise recommendation and alternatives.


---

# Product Requirements Document

## 1. Product overview

WhatIf Studio is a personal decision workspace that helps an individual structure a consequential decision, define alternatives, identify important factors, model assumptions, compare possible outcomes and later review what actually happened.

It does not predict the future, guarantee outcomes or choose for the user. It makes trade-offs and assumptions visible.

## 2. Problem

People make decisions with fragmented information and informal mental models. They may compare options in notes, spreadsheets, calculators or AI chats, but those artifacts are difficult to revise, reproduce and revisit. A useful decision process needs persistent context, transparent calculations and a record of what changed.

## 3. Product promise

A user can:
1. Create a decision space.
2. Define alternatives.
3. Identify important factors and variables.
4. Enter assumptions and unknowns.
5. Create multiple scenarios.
6. Calculate and compare outcomes.
7. Understand sensitivity and trade-offs.
8. Record a choice and action plan.
9. Revisit the decision and compare expectations with actual outcomes.

## 4. Target users

Initial target: individual consumers facing a meaningful personal decision, especially career, education and major purchase decisions.

Personas:
- Career explorer: deciding whether to stay, switch jobs or retrain.
- Education planner: comparing further study, study abroad or continued employment.
- Purchase planner: comparing ownership versus alternatives over a defined period.
- General decision maker: needs a structured way to compare custom alternatives.

Do not assume all users are financially sophisticated. Explain units and formulas in plain language.

## 5. MVP templates

### Career decision
Compare staying in a current role, changing jobs, retraining or another user-defined path.
Inputs can include current income, expected income, savings, monthly expenses, learning costs, transition duration, income interruption and growth assumptions.
Outputs include cumulative income, transition cost, runway, break-even period and non-financial criteria.

### Education decision
Compare studying, working while studying, studying abroad or another path.
Inputs can include tuition, fees, living costs, relocation, scholarships, funding, current income, study duration, work availability and post-study income assumptions.
Outputs include total cost, funding gap, cash flow, income opportunity cost and break-even estimate where meaningful.

### Lifestyle / major purchase
Compare buying, financing, leasing/renting where relevant, or not purchasing.
Inputs can include purchase price, down payment, loan terms, fees, monthly running costs, maintenance, insurance, usage, ownership duration and resale assumption.
Outputs include total cost of ownership, cumulative cost, monthly cost and financing totals.

### Custom decision
User defines title, description, alternatives, comparison criteria and optional custom variables. MVP custom decisions support structured comparison and qualitative scoring. Do not promise automatic financial modelling for arbitrary custom topics.

## 6. Product principles

- User agency: explain, do not prescribe.
- Transparency: show assumptions, formulas and uncertainty.
- Reproducibility: saved inputs plus model version reproduce outputs.
- Persistence: decision spaces survive sessions and can be revisited.
- Practicality: avoid unnecessary complexity.
- Accessibility: charts never carry meaning alone.
- Privacy: private by default and minimal data collection.
- Honesty: distinguish known, estimated, assumed and unknown values.

## 7. Main capabilities

### Account and onboarding
- Sign up, sign in, sign out, password reset and account deletion.
- Optional demo mode only if implemented securely and clearly separated from persisted accounts.
- Collect minimal profile settings: display name optional, locale, timezone, preferred currency.
- Explain what the product does and does not do.

### Dashboard
- List active/recent decision spaces.
- Create decision from template or custom.
- Show status, last updated, next review date and selected outcome if recorded.
- Empty state with a clear create action.

### Decision space
- Title, description, category, status, target decision date, review date.
- Alternatives/options.
- Factors/criteria and relative importance.
- Variables and assumptions.
- Scenarios and immutable calculation history.
- Comparison.
- Selected outcome, action items and review journal.

### Scenarios
- Create, rename, duplicate, archive and delete with confirmation.
- Each scenario stores its own values or references a documented base configuration.
- Changing one scenario cannot mutate another.
- Reset to baseline is explicit and confirmable.
- Support scenario labels such as Conservative, Expected and Optimistic only as user-defined labels; do not imply statistically calibrated probabilities.

### Results
- Show values, units, currency, period and horizon.
- Show formula explanation and input assumptions.
- Show missing inputs and warnings.
- Compare options/scenarios on consistent time horizons.
- Show sensitivity only for supported variables and models.
- Export a decision summary in a later milestone.

### Decision journal
- Record selected option, rationale, confidence, decision date and review date.
- Add action items with due date and status.
- At review, record actual outcome and compare with original expectation.
- Preserve original snapshots.

## 8. Status lifecycle

Decision space statuses:
- `DRAFT`: being created; may be incomplete.
- `ACTIVE`: ready for scenario exploration.
- `DECIDED`: user recorded an outcome.
- `ARCHIVED`: hidden from active workspace; remains accessible.
- `DELETED`: soft-deleted during retention window, then eligible for permanent purge.

Transitions must be explicit. A user can reopen a decided space to review or revise it; preserve the historical decision record.

## 9. Non-goals for MVP

- Automated bank/account connections.
- Investment, tax, legal, medical or other regulated advice.
- Market prediction or real-time data feeds.
- Arbitrary AI-generated probabilistic forecasting.
- Social feed, public sharing, collaboration and team workspaces.
- Separate native iOS/Android applications.
- Automatic web research.
- Relationship compatibility scoring or psychological diagnosis.
- Guaranteeing employment, admission, financial or life outcomes.

## 10. Success measures

Activation:
- User creates a decision space.
- User adds at least two options.
- User enters required assumptions.
- User creates at least two scenarios.
- User runs a calculation and views a comparison.

Engagement:
- Scenario edits and recalculations.
- Return visits to an existing decision.
- Action items created/completed.
- Decision reviews submitted.

Quality:
- Calculation reproducibility.
- Error rate and failed save rate.
- Time to first useful comparison.
- User understanding of assumptions and limitations.

Initial beta targets are hypotheses, not industry benchmarks:
- 10–20 private beta users.
- 70% of activated users complete a decision space.
- 60% create at least two scenarios.
- 30% return within 30 days.
- At least three users demonstrate willingness to pay in a real test.

## 11. Product risks

- Users may use generic AI chat instead; persistent modelling and review loop must be demonstrably better.
- Incorrect calculations undermine trust; use audited formulas and tests.
- Universal scope can become overwhelming; launch with three templates.
- Users may mistake projections for predictions; explain limitations in context.
- Consumer recurring usage may be low; test one-time decision purchase alongside subscription.
- Sensitive personal data creates privacy risk; minimize and protect it.


---

# Milestone Plan

Milestones are sequential. Each milestone has a testable exit gate. Do not begin feature expansion while a foundational gate is failing.

| ID | Milestone | Outcome | Dependency |
|---|---|---|---|
| M00 | Repository discovery & product setup | Confirm repo state, decisions, implementation tracker | None |
| M01 | Monorepo foundation | Runnable web/API, shared packages, CI, local DB | M00 |
| M02 | Identity, security & account settings | Secure accounts and user-scoped access | M01 |
| M03 | Core decision workspace | CRUD decision spaces, options, factors | M02 |
| M04 | Variables, assumptions & templates | Declarative templates and validated inputs | M03 |
| M05 | Decision engine v1 | Deterministic models and reproducible snapshots | M04 |
| M06 | Scenario management | Isolated scenarios, clone/reset/archive | M05 |
| M07 | Visual workspace & comparison | Responsive editor, charts, comparison | M06 |
| M08 | Sensitivity & explanation | Sensitivity for supported models, transparent formulas | M07 |
| M09 | Decision outcome & journal | Decision capture, actions and reviews | M03, M07 |
| M10 | AI assistance | Structured suggestions and explanations with consent | M04, M05, M07 |
| M11 | Export, entitlements & monetization experiments | PDF/CSV, feature limits, payment-ready architecture | M07, M09 |
| M12 | Hardening, beta and release | Security, accessibility, E2E, operations, beta readiness | All |

## Critical vertical slice

The first end-to-end slice must be completed by M07:

1. Create a career decision.
2. Add two options: stay and transition.
3. Enter income, savings, expenses, transition costs and duration.
4. Create two independent scenarios.
5. Run calculations.
6. Compare outputs.
7. Save and reload.
8. Verify a historical snapshot remains unchanged after later edits.

## Release gates

- **Alpha:** M01–M07 complete; one template works end-to-end.
- **Private beta:** M08–M10 complete; journal, explanations, security and accessibility baseline pass.
- **Monetization test:** M11 complete behind feature flags.
- **Public launch candidate:** M12 complete and release checklist signed off.

## Rules for milestone sequencing

- M05 must be complete before UI displays authoritative projections.
- M06 must prove scenario isolation before comparison is trusted.
- M08 must not imply probabilistic certainty.
- M10 must not be a dependency for core usage.
- M11 payments must be disabled until provider, jurisdiction, tax, refund and compliance decisions are confirmed.


---

# System Architecture

## 1. Architecture overview

A Yarn workspaces monorepo with a responsive React PWA, NestJS API, PostgreSQL database and pure TypeScript decision engine.

```text
Browser / PWA
  └── React + TypeScript + Vite
       ├── Feature modules
       ├── TanStack Query
       ├── RHF + Zod
       └── Shared API contracts
              │ HTTPS / JSON
              ▼
       NestJS API
       ├── Auth & users
       ├── Decisions & templates
       ├── Scenarios & snapshots
       ├── Projections & comparison
       ├── Journal & actions
       ├── AI orchestration
       └── Exports / entitlements
              │
       ┌──────┴────────────┐
       ▼                   ▼
  PostgreSQL          Queue (later)
       │              Redis/BullMQ
       ▼
  Prisma ORM

Shared packages:
- decision-engine (pure deterministic TypeScript)
- contracts (DTOs and API response schemas)
- validation (Zod schemas)
- config (shared lint/tsconfig)
```

## 2. Suggested repository

```text
whatif-studio/
├── apps/
│   ├── web/
│   │   └── src/
│   │       ├── app/
│   │       ├── assets/
│   │       ├── components/
│   │       ├── features/
│   │       │   ├── auth/
│   │       │   ├── dashboard/
│   │       │   ├── decisions/
│   │       │   ├── options/
│   │       │   ├── variables/
│   │       │   ├── scenarios/
│   │       │   ├── comparison/
│   │       │   ├── journal/
│   │       │   └── settings/
│   │       ├── hooks/
│   │       ├── layouts/
│   │       ├── lib/
│   │       ├── routes/
│   │       └── screens/
│   └── api/
│       └── src/
│           ├── modules/
│           ├── common/
│           ├── config/
│           └── infrastructure/
├── packages/
│   ├── decision-engine/
│   ├── contracts/
│   ├── validation/
│   └── config/
├── prisma/
├── docs/
├── e2e/
├── scripts/
├── .github/ or .gitlab/
├── package.json
├── yarn.lock
└── .yarnrc.yml
```

## 3. Frontend

- React + TypeScript + Vite.
- React Router with protected route layout.
- TanStack Query for server state; local component state for transient UI state.
- React Hook Form + Zod for forms.
- Tailwind for styling and design tokens.
- ECharts for data visualization.
- Framer Motion for restrained transitions.
- PWA manifest and service worker only after core app behavior is stable.
- Avoid storing sensitive scenario content in browser localStorage. Use secure server persistence; local draft persistence should be explicitly designed and encrypted if necessary.

Feature modules own their components, hooks, API calls, schemas and tests. Shared components remain domain-agnostic.

## 4. Backend

NestJS modules:
- auth
- users
- decisions
- options
- factors
- variables
- templates
- scenarios
- projections
- comparisons
- journal
- actions
- ai
- exports
- entitlements
- health

Use DTO validation at API boundary. Enforce ownership in service/repository queries, not just controller guards. Use transactions for multi-entity writes and snapshot creation.

## 5. Persistence

PostgreSQL with Prisma. Use migrations committed to source control. Use UUID identifiers. Use `Decimal`/integer minor units for monetary values. Store ISO currency codes and explicit units. Store UTC timestamps.

## 6. Calculation execution

MVP calculations can run synchronously for small deterministic models:
- validate request;
- resolve model by stable ID and version;
- validate inputs;
- calculate using pure engine;
- validate outputs;
- persist immutable snapshot and results transactionally;
- return snapshot identifier and results.

Move long-running workloads to a queue only when measured need justifies it.

## 7. API design

REST JSON under `/api/v1`. Use OpenAPI. Standard response envelope is optional, but error format must be consistent. Use cursor pagination for potentially large lists. Use optimistic concurrency (`version` or `updatedAt` precondition) for concurrent edits.

## 8. Error handling

Use stable machine-readable codes, human-readable messages, field-level validation errors and request correlation IDs. Never leak stack traces, SQL details or secrets.

## 9. Environments

- local: Docker Compose PostgreSQL, optional Redis, seeded demo account.
- test: isolated database/schema, deterministic clock where needed.
- staging: production-like configuration and synthetic data.
- production: managed PostgreSQL, HTTPS, secrets manager, backups, monitoring.

## 10. Architecture decisions

- Do not add microservices for MVP.
- Do not add event sourcing for all entities; immutable calculation snapshots provide the required history.
- Do not add a generic workflow engine.
- Do not build a spreadsheet clone or node graph editor.
- Keep AI provider behind an adapter interface.
- Keep payment provider behind an adapter interface.


---

# Data Model & Domain Invariants

## Core entities

### User
- id, email, passwordHash or external identity, emailVerifiedAt
- displayName nullable
- locale, timezone, preferredCurrency
- createdAt, updatedAt, deletedAt
- consent/preferences for AI processing and product communications

### DecisionSpace
- id, ownerUserId
- title, description, category, status
- targetDecisionDate nullable, reviewAt nullable
- templateId nullable, templateVersion nullable
- selectedOptionId nullable
- createdAt, updatedAt, archivedAt, deletedAt
- optimistic concurrency version

### DecisionOption
- id, decisionSpaceId, name, description, sortOrder, archivedAt
- Option is an alternative, not a scenario.

### DecisionFactor
- id, decisionSpaceId, name, description, factorType
- weight nullable, direction nullable, sortOrder
- factorType may be `NUMERIC`, `QUALITATIVE`, `BOOLEAN`, `DATE`, `TEXT`.
- Weight is a preference input, not a universal truth.

### DecisionVariable
- id, decisionSpaceId, key, label, description
- dataType, unit, currencyCode nullable
- required, minValue/maxValue nullable, precision nullable
- sourceKind (`USER`, `AI_SUGGESTED`, `TEMPLATE_DEFAULT`)
- archivedAt
- Variable defines a value that can vary.

### DecisionAssumption
- id, variableId, scenarioId nullable
- valueJson, status (`CONFIRMED`, `ESTIMATE`, `ASSUMPTION`, `UNKNOWN`)
- sourceDescription nullable, notes nullable
- createdAt, updatedAt
- Scenario-specific value overrides the documented baseline. Unknown has no numeric value.

### Scenario
- id, decisionSpaceId, name, description
- baseScenarioId nullable
- status (`ACTIVE`, `ARCHIVED`)
- createdAt, updatedAt
- Scenario is a named set of assumptions. It is not an alternative.

### ScenarioSnapshot
- id, scenarioId, decisionSpaceId
- modelId, modelVersion
- inputPayload JSONB (validated immutable input)
- inputHash
- currency/unit metadata
- calculatedAt, engineVersion
- status (`SUCCEEDED`, `FAILED`)
- errorCode nullable
- Snapshot is immutable after creation.

### ProjectionResult
- id, snapshotId, resultKey, label
- valueJson, unit, currencyCode nullable
- period nullable, metadataJson
- Persist result structure or store a canonical result JSON with indexed summary fields. Choose one approach consistently.

### DecisionOutcome
- id, decisionSpaceId, selectedOptionId
- rationale, confidence nullable (user self-report, not probability)
- decidedAt, reviewAt nullable
- createdAt, updatedAt

### ActionItem
- id, decisionSpaceId, title, description
- dueAt nullable, status (`TODO`, `IN_PROGRESS`, `DONE`, `CANCELLED`)
- createdAt, updatedAt, completedAt nullable

### DecisionReview
- id, decisionSpaceId, outcomeId nullable
- reviewedAt, narrative, actualValues JSONB
- whatWentWell, whatChanged, lessonsLearned
- createdAt

### AuditEvent
- id, actorUserId, resourceType, resourceId
- action, metadata JSONB (no secrets), createdAt
- Use for security-sensitive events and key lifecycle actions; avoid logging sensitive field values.

## Relationships

- User 1—N DecisionSpace.
- DecisionSpace 1—N DecisionOption, DecisionFactor, DecisionVariable, Scenario, ActionItem, DecisionReview.
- DecisionVariable 1—N DecisionAssumption.
- Scenario 1—N ScenarioSnapshot.
- ScenarioSnapshot 1—N ProjectionResult.
- DecisionSpace 1—0..1 current DecisionOutcome (historical outcome revisions may be retained).

## Critical invariants

1. Every user-owned resource has an owner path back to User.
2. Every query/mutation checks owner identity.
3. Option IDs must belong to the same DecisionSpace as the outcome.
4. Scenario IDs must belong to the requested DecisionSpace.
5. A snapshot's input payload, hash, model ID and model version never change.
6. Recalculation creates a new snapshot.
7. Deleting a scenario must not cascade-delete snapshots required for history unless user explicitly requests permanent deletion and retention policy allows it.
8. Unknown values remain unknown; never coerce null to zero.
9. Currency code is mandatory for monetary inputs/results.
10. Units and periods must be explicit.
11. A scenario cannot inherit from itself or create inheritance cycles.
12. Archive and soft-delete behavior is consistent and documented.
13. A selected option must be an active option in that decision space.
14. A template version is pinned when a decision is created; template upgrades do not silently rewrite existing decisions.
15. User-entered values and AI suggestions remain distinguishable.

## Deletion lifecycle

- Normal delete is soft delete with recovery window.
- Permanent delete is an explicit account/data deletion workflow.
- Account deletion must remove or anonymize personal data according to the published retention policy and legal requirements.
- Backups age out on a documented schedule; explain that deletion from backups may be delayed.


---

# API Specification (MVP)

Base path: `/api/v1`. JSON over HTTPS. Authenticated endpoints require a valid session/token. All IDs are UUIDs. The API must enforce ownership.

## Conventions

- `GET` is read-only.
- `POST` creates or executes an operation.
- `PATCH` partially updates.
- `DELETE` soft-deletes or archives according to endpoint documentation.
- Use `If-Match` or `version` for concurrent updates on editable aggregate resources.
- List endpoints support cursor pagination: `limit`, `cursor`.
- Return stable error codes and request ID.

Example error:
```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "Some fields need attention.",
    "requestId": "uuid",
    "fields": [{"path": "title", "code": "REQUIRED", "message": "Title is required."}]
  }
}
```

## Authentication & user

- `POST /auth/register`
- `POST /auth/login`
- `POST /auth/logout`
- `POST /auth/refresh` (if refresh-token architecture selected)
- `POST /auth/forgot-password`
- `POST /auth/reset-password`
- `GET /users/me`
- `PATCH /users/me`
- `DELETE /users/me` (account deletion request)

Security requirements: rate-limit auth endpoints, generic forgot-password response, secure password hashing, email verification policy, secure cookie or token storage decision documented before release.

## Templates

- `GET /templates`
- `GET /templates/:templateId`
- `GET /templates/:templateId/versions/:version`

Template payload includes schema version, fields, validation constraints, model ID/version and display metadata.

## Decision spaces

- `GET /decisions`
- `POST /decisions`
- `GET /decisions/:decisionId`
- `PATCH /decisions/:decisionId`
- `POST /decisions/:decisionId/archive`
- `POST /decisions/:decisionId/restore`
- `DELETE /decisions/:decisionId`

Create payload:
```json
{
  "title": "Should I change careers?",
  "description": "Compare staying with transitioning.",
  "category": "CAREER",
  "template": {"id": "career-v1", "version": "1.0.0"}
}
```

## Options and factors

- `POST /decisions/:decisionId/options`
- `PATCH /decisions/:decisionId/options/:optionId`
- `DELETE /decisions/:decisionId/options/:optionId`
- `POST /decisions/:decisionId/factors`
- `PATCH /decisions/:decisionId/factors/:factorId`
- `DELETE /decisions/:decisionId/factors/:factorId`
- `POST /decisions/:decisionId/options/reorder`

## Variables and assumptions

- `GET /decisions/:decisionId/variables`
- `POST /decisions/:decisionId/variables`
- `PATCH /decisions/:decisionId/variables/:variableId`
- `DELETE /decisions/:decisionId/variables/:variableId`
- `GET /decisions/:decisionId/assumptions`
- `PUT /decisions/:decisionId/assumptions` (bulk upsert for a scenario/baseline; validate ownership and schema)

## Scenarios

- `GET /decisions/:decisionId/scenarios`
- `POST /decisions/:decisionId/scenarios`
- `GET /decisions/:decisionId/scenarios/:scenarioId`
- `PATCH /decisions/:decisionId/scenarios/:scenarioId`
- `POST /decisions/:decisionId/scenarios/:scenarioId/duplicate`
- `POST /decisions/:decisionId/scenarios/:scenarioId/reset`
- `POST /decisions/:decisionId/scenarios/:scenarioId/archive`
- `DELETE /decisions/:decisionId/scenarios/:scenarioId`

## Calculation and results

- `POST /decisions/:decisionId/scenarios/:scenarioId/simulate`
- `GET /decisions/:decisionId/scenarios/:scenarioId/snapshots`
- `GET /decisions/:decisionId/snapshots/:snapshotId`
- `POST /decisions/:decisionId/compare`
- `POST /decisions/:decisionId/sensitivity`

Simulation request:
```json
{
  "modelId": "career-cashflow",
  "modelVersion": "1.0.0",
  "inputs": {
    "currency": "NPR",
    "horizonMonths": 60,
    "currentMonthlyIncome": "80000",
    "monthlyExpenses": "45000"
  }
}
```

The actual schema is template/model-specific. Decimal monetary values should be represented as decimal strings at API boundaries. Server validates model ID/version and all input fields. A client cannot submit arbitrary result values.

## Outcome, actions and reviews

- `PUT /decisions/:decisionId/outcome`
- `GET /decisions/:decisionId/outcome`
- `POST /decisions/:decisionId/actions`
- `PATCH /decisions/:decisionId/actions/:actionId`
- `DELETE /decisions/:decisionId/actions/:actionId`
- `POST /decisions/:decisionId/reviews`
- `GET /decisions/:decisionId/reviews`

## AI assistance

- `POST /ai/structure-decision`
- `POST /ai/suggest-variables`
- `POST /ai/explain-snapshot`
- `POST /ai/suggest-review-questions`

AI endpoints return drafts/proposals with provenance labels. They do not mutate decision data. User acceptance is a separate explicit API call through normal domain endpoints.

## Exports and entitlements

- `POST /decisions/:decisionId/exports`
- `GET /exports/:exportId`
- `GET /users/me/entitlements`

Export jobs may be synchronous for small CSVs and queued for PDFs. Never expose another user's export by guessing its ID.


---

# Decision Engine Specification

## Purpose

A standalone, deterministic TypeScript package that calculates supported decision models. It is the sole authority for numerical projections shown by the product.

## Package boundary

The engine must not depend on React, NestJS, Prisma, HTTP, browser APIs, external services or process-global state.

## Generic contract

```ts
export interface ScenarioModel<TInput, TResult> {
  readonly id: string;
  readonly version: string;
  validate(input: unknown): TInput;
  calculate(input: TInput): TResult;
}

export interface CalculationMetadata {
  modelId: string;
  modelVersion: string;
  engineVersion: string;
  currency?: string;
  units: Record<string, string>;
  calculatedAt: string;
}

export interface CalculationEnvelope<TResult> {
  inputHash: string;
  metadata: CalculationMetadata;
  result: TResult;
  warnings: CalculationWarning[];
}

export interface CalculationWarning {
  code: string;
  message: string;
  field?: string;
  severity: "INFO" | "WARNING" | "BLOCKING";
}
```

## Numerical rules

- Use a decimal arithmetic library or integer minor units for money.
- Define rounding mode and scale per currency/model.
- Never mix currencies without an explicit conversion rate, source, timestamp and user confirmation. MVP should reject mixed currency in one calculation.
- Never assume an unknown value is zero.
- Distinguish nominal and inflation-adjusted values. MVP may use nominal values only but must label them.
- Specify whether a rate is annual effective, annual nominal or monthly.
- Convert annual growth to monthly consistently; document compounding convention.
- Avoid date arithmetic based on fixed 30-day months where calendar months matter.
- Validate division by zero, negative duration, impossible rates and overflow.
- Ensure output includes units and time period.
- Deterministic output for identical validated input + model version.
- Hash canonicalized inputs; object key order must not change hash.
- Store exact model version and engine version in snapshot.

## Model families

1. Deterministic: total cost, loan amortization, monthly expense.
2. Time series: income growth, cash flow, savings runway.
3. Branching: compare alternative paths over time.
4. Sensitivity: vary one selected input across a user-specified range while holding others fixed.
5. Probabilistic: explicitly out of MVP until defensible distributions and calibration are available.

## Pipeline

1. Resolve model by exact ID and version.
2. Parse and validate input.
3. Reject unknown fields unless schema explicitly allows them.
4. Resolve baseline and scenario overrides.
5. Validate units, currencies and required values.
6. Execute pure calculation.
7. Validate output shape and numeric bounds.
8. Produce warnings and explanation metadata.
9. Canonicalize inputs and calculate input hash.
10. Persist immutable snapshot and result transactionally.
11. Return snapshot ID, output, warnings and formula explanation.

## Career model v1: cash-flow comparison

Inputs per option:
- currency
- horizonMonths (positive integer)
- startingMonthlyIncome
- monthlyExpenses
- initialTransitionCost
- incomeGapMonths
- incomeDuringGap (default must be explicitly provided or schema-defined)
- expectedMonthlyIncomeAfterTransition
- annualIncomeGrowthRate (explicit rate convention)
- optional monthlyRecurringLearningCost and oneTimeLearningCost

Outputs:
- monthly cash-flow series
- cumulative net cash flow
- total income
- total expenses
- transition costs
- ending cumulative balance relative to model start
- break-even month, nullable when not reached
- runway warnings if initial savings are insufficient (only when savings input is present)

Do not label cumulative cash flow as wealth or net worth. This is a simplified model excluding taxes, benefits, inflation and many real-world factors unless later added.

## Education model v1: cost and opportunity cost

Inputs:
- currency, durationMonths, tuitionTotal or tuitionSchedule (choose one representation)
- monthlyLivingCost
- oneTimeFees
- relocationCost
- scholarshipAmount and timing
- currentMonthlyIncome
- incomeDuringStudy
- postStudyMonthlyIncome
- postStudyStartMonth
- horizonMonths

Outputs:
- tuition total
- living cost total
- one-time costs
- scholarship offset
- income earned during study
- foregone income relative to a clearly defined baseline
- net cash requirement
- post-study income projection
- break-even month only if comparison baseline and calculation definition are supplied

Avoid double-counting living costs or foregone income. Document the comparison baseline.

## Purchase model v1: total cost of ownership

Inputs:
- currency, ownershipMonths
- purchasePrice, downPayment
- loanPrincipal or derived financed amount
- annualInterestRate and rate convention
- loanTermMonths
- fees
- monthlyMaintenance, monthlyInsurance, monthlyFuelOrUsage
- annualMaintenanceGrowthRate optional
- resaleValue at horizon optional and clearly labeled estimate

Outputs:
- payment schedule
- total interest
- total fees
- operating costs
- resale credit (if supplied)
- total cost of ownership
- average monthly cost
- outstanding loan at horizon
- warnings for loan term mismatch and resale assumptions

No tax, depreciation or insurance legal advice. A missing resale value means no resale credit is applied and a warning is shown; it is not interpreted as guaranteed zero resale value.

## Scenario isolation

- Scenario values are independent.
- Duplicating a scenario copies current assumptions into a new scenario but does not copy snapshot identity.
- Reset behavior must state whether it resets to decision baseline or a selected source scenario.
- A simulation reads a consistent version of the scenario input.
- Concurrent edits must not produce a mixed snapshot.

## Tests

- Golden test fixtures for every model version.
- Boundary tests: zero, negative, very large, fractional, missing and unknown.
- Property tests for monotonic relationships where mathematically valid.
- Determinism test.
- Snapshot immutability test.
- Currency/unit validation tests.
- Regression fixtures for every bug fixed.


---

# Template Specifications

Templates define the guided data-entry experience, default options, variables, validation and model mapping. A template is versioned and immutable once published.

## Shared template structure

```ts
interface DecisionTemplate {
  id: string;
  version: string;
  category: "CAREER" | "EDUCATION" | "PURCHASE";
  title: string;
  description: string;
  defaultOptions: TemplateOption[];
  factors: TemplateFactor[];
  variables: TemplateVariable[];
  modelBindings: ModelBinding[];
  onboardingQuestions: Question[];
}
```

Each variable declares:
- stable key
- label and help text
- data type
- unit and currency behavior
- required/optional
- validation bounds
- default value only where safe and explicitly labeled
- status/provenance
- which option/scenario it applies to

## Career: `career-v1`

Suggested starter options:
- Stay in current role.
- Change job / career.
- Retrain before transitioning.

Variables:
- currentMonthlyIncome (money/month)
- expectedMonthlyIncomeByOption (money/month)
- monthlyExpenses (money/month)
- currentSavings (money)
- oneTimeTrainingCost (money)
- monthlyTrainingCost (money/month)
- transitionDurationMonths (months)
- incomeGapMonths (months)
- incomeDuringGap (money/month)
- annualIncomeGrowthRate (percentage/year, convention defined)
- projectionHorizonMonths (months)

Validation:
- currency required for all money values.
- duration/horizon positive integer; gap cannot exceed horizon.
- income and expenses cannot be negative.
- savings may be zero.
- growth rate bounded by documented model limit; negative growth may be valid.
- unknown expected income must block models requiring it, not default to current income.

Outputs:
- cash-flow timeline, cumulative cash flow, transition costs, break-even and runway where inputs support them.
- qualitative factors: learning, stability, interest, flexibility, location, family impact. These are user ratings, not objective predictions.

## Education: `education-v1`

Suggested options:
- Continue working.
- Study locally.
- Study abroad.
- Work while studying.

Variables:
- tuitionTotal
- monthlyLivingCost
- oneTimeFees
- relocationCost
- scholarshipAmount
- scholarshipTiming
- studyDurationMonths
- currentMonthlyIncome
- incomeDuringStudy
- postStudyMonthlyIncome
- postStudyStartMonth
- projectionHorizonMonths
- fundingAvailable

Validation:
- scholarship cannot exceed applicable eligible cost unless explicitly allowed.
- study duration must be less than or equal to horizon.
- post-study income starts after study period unless user explicitly models overlap.
- funding gap is shown only if fundingAvailable is known.
- distinguish total economic cost from cash funding requirement.

Outputs:
- total education cost, net cost after scholarship, income during study, foregone income, cash funding gap and post-study projection.

## Purchase: `purchase-v1`

Suggested options:
- Buy outright.
- Finance purchase.
- Rent/use alternative.
- Delay purchase.

Variables:
- purchasePrice
- downPayment
- annualInterestRate
- loanTermMonths
- ownershipMonths
- fees
- monthlyMaintenance
- monthlyInsurance
- monthlyUsageCost
- resaleValueAtEnd
- alternativeMonthlyCost

Validation:
- down payment cannot exceed purchase price.
- financed principal must be non-negative.
- interest rate convention explicit.
- loan term and ownership horizon may differ; compute outstanding balance at horizon.
- resale is optional estimate.
- do not compare a financed monthly payment against an outright purchase without cumulative cost view.

Outputs:
- loan schedule, total interest, total cash outflow, operating costs, resale credit, total ownership cost, average monthly cost and comparison against alternative.

## Custom decision: `custom-v1`

- User defines 2+ options.
- User defines qualitative criteria and optional numeric values.
- Support weighted scoring only when the user chooses weights.
- Normalize scores only with a clearly disclosed method.
- Show each score and weight; never hide the underlying values.
- No automatic formula inference for arbitrary topics in MVP.


---

# UX, Information Architecture & User Flows

## Product navigation

Primary navigation:
- Dashboard
- My Decisions
- Templates
- Decision History
- Settings

Decision workspace tabs/sections:
- Overview
- Options
- Assumptions
- Scenarios
- Compare
- Plan & Review

## Desktop workspace

- Left rail: decision title, options and scenario list.
- Center canvas: summary, charts, comparison and timeline.
- Right inspector: selected variable, assumption, formula and provenance.
- Top bar: title, save state, scenario actions, compare, export.
- Avoid overwhelming users with every field at once. Group inputs into progressive sections.

## Mobile workspace

- Compact top bar.
- Horizontal scenario selector.
- Main visualization and concise explanation.
- Edit assumptions via bottom sheet or full-screen form.
- Comparison becomes a dedicated screen with horizontal scrolling only where necessary.
- Ensure touch targets and sticky actions do not cover content or keyboard.
- Do not force desktop three-column layout onto narrow screens.

## First-time user flow

1. Landing / product explanation.
2. Sign up or continue with available auth method.
3. Onboarding: choose preferred currency, locale and timezone; allow skip where possible.
4. Dashboard empty state.
5. Create decision from template or custom.
6. Give title and description.
7. Review starter options; rename/add/remove.
8. Enter required assumptions with contextual help.
9. Create first scenario; duplicate to create a second.
10. Run calculation.
11. Review outputs and warnings.
12. Compare scenarios/options.
13. Save and optionally record selected outcome.
14. Set a review date.

## Decision creation flow

- Validate minimum title and category.
- Template selection pins a version.
- Offer sensible starter options, but user may edit them.
- Do not force every optional variable at creation.
- Explain which fields are required for the first calculation.
- Allow draft state before all inputs are complete.

## Scenario flow

- Create baseline scenario.
- Duplicate to create alternative assumptions.
- Clearly show what is inherited and what is overridden.
- Editing scenario A never changes scenario B.
- Recalculate explicitly or auto-calculate with clear progress; avoid expensive surprise calls.
- Display latest successful snapshot separately from unsaved changes.
- If inputs changed after calculation, mark results “out of date” until recalculated.

## Compare flow

- Require comparable model outputs, compatible units/currencies and consistent horizons.
- Explain when comparison is incomplete.
- Allow selection of metrics to compare.
- Do not rank a winner automatically unless the user explicitly configures a scoring method.
- Highlight trade-offs, not just one aggregate score.
- Provide a table alternative to charts.

## Outcome and review flow

- Record chosen option, rationale and confidence (self-reported).
- Create action items with optional due dates.
- At review date, invite user to record actual results.
- Compare actual values with original assumptions, but avoid shaming language.
- Preserve original projection and show what changed.

## Global UI states

Every major screen needs:
- initial loading
- empty state
- partial data
- validation error
- server error with retry
- offline/connection lost
- permission denied
- archived/deleted state
- stale calculation state
- success confirmation

## Accessibility

- Keyboard navigation for all core flows.
- Visible focus indicators.
- Semantic headings and landmarks.
- Labels and descriptions for inputs.
- Error messages programmatically associated with fields.
- Color is never the only status signal.
- Chart summaries and data tables.
- Reduced motion support.
- Test contrast and touch target sizes.


---

# AI Assistance Specification

## Role

AI is an optional assistant for structuring and explaining decisions. It is not the calculator, source of truth, or decision maker.

## Supported capabilities

1. Parse a natural-language decision description into a draft structure.
2. Suggest alternatives for user review.
3. Suggest variables and missing questions.
4. Explain a completed snapshot using engine-provided facts.
5. Suggest review questions after the decision.
6. Summarize a user's own decision history.

## Forbidden behavior

- Invent user facts or silently write them into a decision.
- Set confirmed values without explicit acceptance.
- Calculate official results in model prose.
- Claim a scenario is likely or guaranteed without a calibrated model.
- Recommend financial, medical or legal actions as professional advice.
- Infer sensitive attributes.
- Use one user's data in another user's response.
- Expose system prompts, secrets, provider credentials or other users' content.

## Structured workflow

Natural language
→ extraction request with minimal context
→ schema-constrained draft response
→ server-side schema validation
→ provenance tagging (`AI_SUGGESTED`)
→ user preview and explicit confirmation
→ normal domain API mutation
→ deterministic engine calculation
→ AI explanation grounded only in returned snapshot facts.

## Provider adapter

Define an interface independent of vendor:
- generateStructuredDraft
- generateExplanation
- healthCheck (optional)
- model metadata and usage metadata

Provider credentials remain server-side. Add timeouts, rate limits, cost limits, retries only for safe transient failures, and structured error handling.

## Consent and privacy

- AI features are optional.
- Explain what content is sent to the provider.
- Do not send account credentials or unrelated personal data.
- Allow user to disable AI.
- Store minimal AI request metadata; avoid retaining full prompts/responses unless needed and disclosed.
- Provide a no-AI manual workflow.

## Explanation grounding

An explanation request receives:
- model ID/version
- snapshot outputs
- input summary
- warnings
- formula definitions
- units and horizon

The model may explain those facts but cannot alter them. Validate generated claims against supplied facts where feasible. If it cannot explain a result, it must say so.


---

# Security, Privacy & Trust

## Security baseline

- HTTPS in staging/production.
- Secure password hashing (Argon2id or appropriately configured bcrypt).
- Rate limits on auth, AI and expensive operations.
- Secure session strategy; HttpOnly, Secure, SameSite cookies if cookie-based.
- CSRF protection when cookie auth requires it.
- Strict CORS allowlist.
- Validate all input at server boundary.
- Parameterized database access via Prisma.
- Authorization checks on every user-owned resource.
- Secrets only in environment/secret manager.
- No secrets in frontend bundles, logs, source control or error messages.
- Dependency scanning and regular updates.
- Security headers and Content Security Policy.
- File export paths must be non-guessable and authorization checked.
- Avoid unsafe HTML rendering.

## Privacy baseline

- Private by default.
- Collect only data required for product functionality.
- Explain AI data processing before use.
- Provide account export and deletion path.
- Define retention for deleted records, logs, exports and backups.
- Do not sell personal decision data.
- Do not use user decision content for model training unless a separate explicit opt-in and lawful basis exist.
- Do not log raw financial inputs, passwords, tokens or sensitive decision narratives.

## Threat scenarios

- IDOR: user changes resource ID to access another user's decision.
- Account takeover: credential stuffing or reset abuse.
- Session theft: insecure token storage.
- Prompt injection: user content attempts to override AI system behavior.
- Data leakage: AI provider receives excessive context.
- Calculation tampering: client submits forged outputs.
- Snapshot tampering: historical results are overwritten.
- Export leakage: public or predictable file URL.
- Denial of service: repeated expensive simulation/AI calls.

## Required mitigations

- Owner-scoped repository methods and tests.
- Rate limits and abuse monitoring.
- Server-side engine execution.
- Immutable snapshot persistence.
- AI prompt isolation and output validation.
- Short-lived signed export URLs after authorization.
- Audit events for account and decision lifecycle actions.
- Backup and restore drills.


---

# Testing Strategy

## Test pyramid

### Unit
- Pure decision engine formulas and validation.
- Domain services and mapping logic.
- Shared schemas.
- UI components with meaningful logic.

### Integration
- NestJS services + test PostgreSQL.
- Prisma transactions and constraints.
- Authorization and ownership checks.
- Snapshot creation and immutability.
- API validation/error format.

### End-to-end
Playwright journeys:
1. Register/login.
2. Create career decision.
3. Add two options.
4. Enter assumptions.
5. Create and duplicate scenarios.
6. Simulate both.
7. Compare outputs.
8. Reload and verify persistence.
9. Edit scenario and verify old snapshot remains.
10. Record outcome and review.
11. Archive and restore.
12. Delete with confirmation.

## Decision engine test requirements

- Golden fixtures per model/version.
- Decimal precision and rounding.
- Input validation boundaries.
- Missing vs zero behavior.
- Negative and extreme values.
- Currency mismatch rejection.
- Unit mismatch rejection.
- Deterministic output.
- Input hash canonicalization.
- Snapshot immutability.
- Sensitivity monotonicity where mathematically valid.
- Regression tests for each defect.

## Security tests

- Cross-user access denied for every resource family.
- Invalid/expired session rejected.
- Auth rate limits.
- CSRF/CORS behavior.
- AI response schema validation.
- Export access authorization.
- Deleted/archived record behavior.

## UI quality

- Responsive screenshots at representative mobile, tablet and desktop widths.
- Keyboard-only completion of core workflow.
- Screen-reader labels and errors.
- Chart text/table alternative.
- Reduced motion.
- No horizontal overflow except intentional comparison tables.
- Loading, empty, stale, offline and error states.

## Release acceptance

- All critical E2E flows pass.
- No open critical/high security issues.
- No known data-loss or cross-tenant access issue.
- Calculation fixtures reviewed.
- Backup restore tested.
- Error monitoring configured.
- Privacy/terms/support content ready before public launch.


---

# Deployment & Operations

## Local development

- Pin Node version.
- Enable Corepack and Yarn Berry.
- `yarn install --immutable`.
- Docker Compose PostgreSQL.
- `.env.example` documents all required variables without real secrets.
- Provide `yarn dev`, `yarn build`, `yarn lint`, `yarn typecheck`, `yarn test`, `yarn test:e2e`, `yarn db:migrate`, `yarn db:seed`.

## CI pipeline

Stages:
1. Install immutable dependencies.
2. Formatting check.
3. Lint.
4. Typecheck.
5. Unit tests.
6. Integration tests with ephemeral PostgreSQL.
7. Build all workspaces.
8. E2E tests for staging or merge-gated pipeline.
9. Dependency/security scan.
10. Build deployable artifacts.

Fail pipeline on any required gate. Cache dependencies safely.

## Environments

- Development: local synthetic data.
- Test: disposable DB.
- Staging: production-like, no copied production personal data.
- Production: restricted access, managed secrets, backups and monitoring.

## Database operations

- Migrations are reviewed and committed.
- Prefer backward-compatible expand/contract migrations.
- Backup before risky production migration.
- Test restore, not just backup creation.
- Never run destructive migration automatically without an explicit release plan.

## Observability

Capture:
- request ID, endpoint, status, duration
- error code and stack trace in protected server logs
- calculation model ID/version and duration
- AI provider latency/cost metadata without sensitive prompt content
- queue depth if queues are introduced

Metrics:
- API availability/latency
- failed saves
- simulation errors by model version
- AI errors and usage cost
- database health
- export failures

## Release strategy

- Feature flags for AI, billing and new model versions.
- Deploy to staging, run smoke/E2E suite, then production.
- Rollback application independently where schema compatibility allows.
- Maintain a release checklist and incident contact.

## Environment variable groups

Document names and purpose in `.env.example`, including:
- DATABASE_URL
- AUTH/session secrets
- WEB_ORIGIN / CORS origins
- AI provider base URL, key and model (optional)
- email provider settings (optional)
- storage provider settings (optional)
- payment provider settings (disabled until selected)
- logging/monitoring DSN

Never commit populated `.env` files.


---

# Monetization & Product Analytics

## Monetization hypotheses

These are experiments, not validated prices.

- Free: one active decision, starter templates, limited scenarios and basic comparisons.
- Decision Pass: one-time purchase for extended scenario analysis, sensitivity and export on one decision.
- Plus: monthly subscription for multiple active decisions, expanded models, history and AI assistance.

Illustrative test ranges previously considered:
- Decision Pass: USD 4.99–9.99 per decision.
- Plus: USD 7.99–12.99/month.

Do not hardcode prices or currencies. Use server-side product configuration and provider price IDs.

## Billing architecture

- Provider adapter interface.
- Server-side entitlement calculation.
- Webhook signature verification and idempotency.
- Entitlement checks server-side, not only in UI.
- Grace periods, cancellation, refunds and failed payment states explicitly modelled.
- Do not activate paid entitlements based solely on client callback.
- Keep payment disabled until provider, market availability, tax, refunds, terms and legal requirements are confirmed.

## Analytics events

Track minimal product events:
- account_created
- onboarding_completed
- decision_created
- option_added
- assumptions_completed
- scenario_created
- simulation_completed
- comparison_viewed
- outcome_recorded
- review_completed
- export_created
- entitlement_started/cancelled

Do not include raw titles, free-text narratives, exact financial inputs or sensitive content in analytics events.

## Funnel

Activation = user creates a decision, adds at least two options, completes required inputs, creates two scenarios, runs a simulation and views a comparison.

Measure:
- time to first comparison
- activation rate
- scenario count
- return rate
- decision review completion
- willingness to pay and conversion by cohort

Do not optimize for time spent or notifications at the expense of user trust.


---

# Edge Case Catalog

The implementation must cover these cases. Add a regression test when an edge case causes a defect.

## Account and access
- Unauthenticated request.
- Expired or revoked session.
- User requests another user's resource ID.
- User account pending deletion.
- Deleted account attempts login.
- Duplicate registration email.
- Password reset token expired, reused or invalid.
- Email provider unavailable.

## Decision space
- Empty title or title at max length.
- Duplicate titles (allowed; IDs distinguish records).
- Create then abandon draft.
- Archive while scenarios exist.
- Restore archived decision.
- Delete decision with history.
- Change category after template-bound variables exist.
- Template version becomes obsolete.
- Selected option is deleted or archived.
- Two tabs edit same decision.
- Network failure during save.

## Variables and assumptions
- Required variable missing.
- Optional variable missing.
- Explicit zero.
- Negative value where prohibited.
- Very large value.
- Decimal precision beyond supported scale.
- Value outside min/max.
- Unknown value.
- AI suggestion not accepted.
- User edits a confirmed assumption.
- Currency missing or mismatched.
- Unit mismatch.
- Scenario override removed; baseline value should become effective.
- Baseline changes after scenario override was created.

## Scenarios
- Duplicate scenario.
- Duplicate name.
- Delete active scenario.
- Archive scenario used in comparison.
- Reset to baseline.
- Reset to another scenario.
- Inheritance cycle attempt.
- Two scenarios edited concurrently.
- Scenario edited while simulation runs.
- Stale calculation shown after input change.
- Recalculate fails but previous successful snapshot exists.
- No successful snapshot exists.

## Calculations
- Zero interest rate.
- Zero duration.
- Negative duration.
- Loan term shorter/longer than ownership period.
- Down payment equals purchase price.
- Down payment exceeds purchase price.
- Income gap equals full horizon.
- Income missing.
- Expenses exceed income.
- Negative growth.
- Extremely high growth.
- Scholarship exceeds eligible cost.
- Post-study income starts before study ends.
- Currency mismatch.
- Rounding at currency minor-unit boundary.
- Break-even never occurs.
- Break-even occurs at month zero.
- Missing resale value.
- Resale estimate exceeds purchase price.
- Model version no longer current.
- Unsupported model ID/version.
- Calculation timeout or internal exception.

## Comparison
- Different currencies.
- Different horizons.
- Different model versions.
- One option missing result.
- One scenario stale.
- Different units.
- Incomparable metrics.
- User selected no metrics.
- Only one scenario.
- Chart dataset contains null values.

## AI
- Provider unavailable or rate-limited.
- Invalid structured response.
- Prompt injection in user description.
- AI proposes an unsafe or irrelevant variable.
- AI suggests a numeric value without evidence.
- AI explanation contradicts snapshot.
- User declines proposal.
- User has disabled AI.
- Provider response contains sensitive content.
- Token/cost limit exceeded.

## UX and device
- Narrow viewport.
- Keyboard covers bottom-sheet controls.
- Slow network.
- Offline during save.
- Refresh during pending save.
- Browser back with unsaved changes.
- Reduced motion enabled.
- Screen reader chart navigation.
- Long labels and localized number formats.
- RTL locale if later supported.
- Browser storage unavailable.
- PWA update while editing.

## Exports and billing
- Export requested for another user's decision.
- Export job fails.
- Signed URL expires.
- User cancels during payment.
- Duplicate webhook.
- Out-of-order webhook.
- Refund or chargeback.
- Entitlement expires during active session.
- Payment provider unavailable.


---

# Decisions & Open Questions

## Locked product decisions

- Product name: WhatIf Studio.
- Positioning: personal decision workspace / Personal Decision Intelligence.
- Primary experience: visual workspace, not chat-first.
- Initial data: manual inputs and user-provided assumptions.
- Platform: responsive web/PWA first; no separate native apps in MVP.
- Initial templates: career, education, lifestyle/major purchase.
- Generic custom decision supports structured qualitative comparison; no arbitrary automatic modelling in MVP.
- AI is optional assistance, not numerical source of truth.
- Core calculation engine is a standalone TypeScript package.
- User data is private by default.

## Technical direction

- React + TypeScript + Vite.
- NestJS + TypeScript.
- PostgreSQL + Prisma.
- Yarn workspaces; no npm.
- Tailwind, TanStack Query, RHF + Zod, Framer Motion, ECharts.
- Strict TypeScript and modular feature architecture.

## Decisions to confirm before public launch

1. Exact authentication strategy: email/password, OAuth providers, or both.
2. Email verification and transactional email provider.
3. Supported initial currencies and locale coverage.
4. Whether Nepal-specific currency formatting and examples are needed at launch.
5. AI provider, model, data retention terms and user consent copy.
6. Hosting region, database provider, object storage and backup retention.
7. Payment provider and supported jurisdictions.
8. Legal entity, terms, privacy policy, refund policy and support channel.
9. Data retention and permanent deletion schedule.
10. Whether offline editing is required in MVP or only offline read/queued draft behavior.

## Safe defaults until confirmed

- No payment processing enabled.
- AI disabled unless provider and privacy configuration are valid.
- Manual entry always available.
- One currency per calculation.
- No external financial data connections.
- No public sharing.
- Private account data.
- No probabilistic outputs.
- Use a documented default currency only as a display preference, never silently assume it for a new financial decision without showing it to the user.


---

# Implementation Status

Update this file after every milestone. Never mark complete without evidence.

| Milestone | Status | Commit/PR | Tests | Notes |
|---|---|---|---|---|
| M00 | Pending | — | — | |
| M01 | Pending | — | — | |
| M02 | Pending | — | — | |
| M03 | Pending | — | — | |
| M04 | Pending | — | — | |
| M05 | Pending | — | — | |
| M06 | Pending | — | — | |
| M07 | Pending | — | — | |
| M08 | Pending | — | — | |
| M09 | Pending | — | — | |
| M10 | Pending | — | — | |
| M11 | Pending | — | — | |
| M12 | Pending | — | — | |

## Current milestone
Not started.

## Blockers
None recorded.

## Known deviations
None recorded.


---

# M00 — Repository Discovery & Product Setup

## Goal
Understand the repository and establish an implementation baseline without destructive changes.

## Tasks
- Inspect files, package manager, branches, existing code, tests and CI.
- Identify reusable modules and technical debt.
- Confirm Node/Yarn versions.
- Create `docs/IMPLEMENTATION_STATUS.md` with milestone checklist.
- Record existing architecture and deviations.
- Add a root `.editorconfig`, `.gitignore` and contribution notes if missing.
- Do not overwrite existing project code until its purpose is understood.

## Acceptance
- Repository report exists.
- Current commands and test state are documented.
- Product documentation is present in `docs/`.
- Open questions and assumptions are recorded.
- No existing functionality has been removed.


---

# M01 — Monorepo Foundation

## Goal
Create a clean, bootable Yarn workspace with web, API, shared packages and CI.

## Tasks
- Configure Yarn Berry workspaces and lockfile.
- Pin Node version and package manager.
- Create `apps/web`, `apps/api`, `packages/decision-engine`, `packages/contracts`, `packages/validation`, `packages/config`.
- Configure strict TypeScript, lint, formatting and path aliases.
- Create React/Vite shell with responsive layout and route placeholder.
- Create NestJS health endpoint.
- Configure PostgreSQL via Docker Compose and Prisma.
- Add initial migration and health checks.
- Add `.env.example`.
- Add CI jobs for install, lint, typecheck, tests and builds.
- Add structured logging and request correlation ID.

## Acceptance
- `yarn install --immutable` succeeds.
- Web and API start locally.
- API health endpoint reports app and database readiness separately.
- Database migration and seed commands work.
- All workspaces typecheck and build.
- CI passes on a clean checkout.


---

# M02 — Identity, Security & Account Settings

## Goal
Deliver secure user accounts and ownership enforcement.

## Tasks
- Implement chosen authentication strategy; document decision.
- Registration, login, logout, session refresh if applicable.
- Password reset and email verification if password auth is used.
- Rate-limit authentication endpoints.
- Implement `GET/PATCH /users/me`.
- Locale, timezone and preferred currency settings.
- Protected routes and session-aware frontend.
- Owner-scoped repository/service patterns.
- Account deletion request and soft-delete lifecycle.
- Security tests for cross-user access.

## Acceptance
- User can register, authenticate, refresh/recover as designed and sign out.
- Unauthenticated access is denied.
- User A cannot read/update/delete User B's resources.
- Sensitive credentials never appear in frontend storage or logs.
- Account deletion path is documented and tested.


---

# M03 — Core Decision Workspace

## Goal
Create, edit, list, archive and restore decision spaces with alternatives and comparison criteria.

## Tasks
- Prisma models and migrations for DecisionSpace, Option, Factor.
- Decision CRUD and owner-scoped endpoints.
- Draft/active/decided/archived lifecycle.
- Add, edit, reorder, archive/delete options.
- Add, edit, reorder factors.
- Dashboard list, empty state, create flow and workspace shell.
- Optimistic concurrency for aggregate edits.
- Seed examples for development only.

## Acceptance
- User can create a draft decision and reload it.
- User can add at least two options and factors.
- Archive/restore works without losing history.
- Invalid option/outcome cross-links are rejected.
- Duplicate titles are allowed.
- Mobile and desktop navigation works.


---

# M04 — Variables, Assumptions & Templates

## Goal
Make decisions model-ready with versioned templates, typed variables and explicit provenance.

## Tasks
- Implement template registry with immutable versions.
- Implement variable definitions and assumption values.
- Add status: confirmed, estimate, assumption, unknown.
- Add baseline and scenario-aware assumption resolution.
- Implement career, education and purchase template definitions.
- Add custom decision qualitative criteria.
- Build grouped input forms with units, help text and validation.
- Mark required inputs and calculation readiness.
- Preserve draft input on validation/network errors.

## Acceptance
- Template version is pinned to decision.
- Existing decisions do not silently change when a template version changes.
- Unknown is distinct from zero.
- User can edit all suggested options/variables.
- Server validates every input; client validation is not trusted.


---

# M05 — Decision Engine v1

## Goal
Deliver pure, deterministic and tested calculation models.

## Tasks
- Implement model registry and generic model contract.
- Implement decimal-safe money utilities and unit/currency validation.
- Implement canonical input hashing.
- Implement career cash-flow model.
- Implement education cost/opportunity-cost model.
- Implement purchase total-cost-of-ownership and loan amortization model.
- Add golden fixtures, boundary tests and property tests.
- Add API simulation orchestration and immutable snapshot persistence.
- Add formula descriptions and warnings.

## Acceptance
- Engine package has no app/framework/database dependencies.
- Identical validated input + model version yields identical output.
- Decimal values are accurate to documented precision.
- Missing values do not become zero.
- Snapshot stores exact input, model version, engine version and output.
- Recalculation creates a new snapshot; old snapshot is unchanged.
- Every model has reviewed golden fixtures and boundary coverage.


---

# M06 — Scenario Management

## Goal
Allow users to explore independent alternative assumption sets safely.

## Tasks
- Create, rename, duplicate, archive and delete scenarios.
- Implement baseline and override resolution.
- Implement explicit reset-to-baseline behavior.
- Prevent cyclic inheritance if inheritance is used; prefer a simple base-scenario snapshot for MVP.
- Add scenario version/concurrency checks.
- Track stale results after edits.
- Keep previous successful snapshot visible with stale label after failed recalculation.
- Add scenario selector and editor UI.

## Acceptance
- Editing scenario A never changes scenario B.
- Duplicate copies current values but has a distinct ID and no copied snapshot identity.
- Reset clearly states what values will be replaced.
- A calculation uses one consistent input version.
- Stale results are visibly distinguished from current results.


---

# M07 — Visual Workspace & Comparison

## Goal
Complete the first end-to-end user journey with understandable visual outputs.

## Tasks
- Desktop three-area workspace: navigation, canvas, inspector.
- Responsive mobile workspace and assumption editor.
- Overview cards and time-series charts.
- Comparison view for options/scenarios.
- Metric selector and accessible table alternative.
- Explain units, currency, horizon and assumptions.
- Add loading, empty, error, stale and partial-data states.
- Autosave with truthful server-confirmed state.
- Add E2E critical vertical slice.

## Acceptance
- Career vertical slice works from create through comparison and reload.
- No dead controls or fake results.
- Charts have title, summary, textual explanation and table.
- Incompatible currencies/units/horizons are blocked or explicitly normalized by a documented rule.
- Mobile workflow is usable without desktop-only interactions.


---

# M08 — Sensitivity & Explanations

## Goal
Help users understand which assumptions influence results, without implying prediction certainty.

## Tasks
- Implement one-variable-at-a-time sensitivity for supported models.
- Allow user-defined ranges with safe bounds.
- Display impact range and method.
- Add formula and input provenance inspector.
- Show warnings for assumptions with high result impact.
- Add plain-language explanation templates; AI explanation remains optional.
- Add tests for sensitivity bounds and monotonicity where applicable.

## Acceptance
- Sensitivity output is reproducible.
- UI states which variable changed and which inputs were held constant.
- No probabilities are shown unless a calibrated probabilistic model exists.
- User can inspect the formula and source inputs.


---

# M09 — Outcomes, Actions & Reviews

## Goal
Close the decision loop by letting users record choices and learn from actual outcomes.

## Tasks
- Record selected option, rationale, confidence and date.
- Validate selected option belongs to decision.
- Add action items with due dates and statuses.
- Add review date and reminders only after notification consent/channel exists.
- Create review form for actual values, narrative, changed assumptions and lessons.
- Compare actual values with original snapshot without overwriting it.
- Support reopening a decided decision.

## Acceptance
- Decision outcome is explicit and user-controlled.
- Confidence is labelled self-reported, not probability.
- Action item lifecycle works.
- Review creates a new historical record.
- Original projection and assumptions remain intact.


---

# M10 — AI Assistance

## Goal
Add optional AI features while preserving numerical integrity and privacy.

## Tasks
- Implement provider adapter and configuration.
- Add structured decision extraction.
- Add option/variable suggestions and missing-question suggestions.
- Validate AI output against shared schemas.
- Mark all suggestions as AI-generated drafts.
- Add explicit user acceptance/rejection UI.
- Add snapshot explanation grounded in engine results.
- Add provider timeout, rate limit, usage/cost cap and safe error state.
- Add consent and AI disable setting.
- Add prompt-injection tests.

## Acceptance
- Core workflows work when AI is unavailable or disabled.
- AI cannot directly mutate confirmed values.
- AI cannot submit official numerical results.
- Malformed output is rejected safely.
- No secrets or unrelated personal data are sent to provider.
- Explanation claims are grounded in supplied snapshot facts.


---

# M11 — Exports, Entitlements & Monetization Experiments

## Goal
Support useful exports and a testable entitlement architecture without prematurely enabling payments.

## Tasks
- CSV export for assumptions, snapshots and comparisons.
- PDF decision summary with assumptions, outputs, warnings and limitations.
- Secure export storage and expiring authorized download links.
- Entitlement service and server-side feature gates.
- Configure free and paid feature definitions in server config.
- Add billing provider adapter interface and webhook idempotency design.
- Keep payment integration behind feature flag until product owner confirms provider/legal details.
- Add analytics events with privacy minimization.

## Acceptance
- Export belongs to requesting user and cannot be accessed by another.
- Export includes model version and timestamp.
- Feature limits enforced server-side.
- Duplicate/out-of-order webhooks do not duplicate entitlements.
- Payment remains disabled by default until explicit configuration.


---

# M12 — Hardening, Beta & Release

## Goal
Prepare a reliable, secure and understandable private beta/public launch candidate.

## Tasks
- Full E2E regression suite.
- Cross-browser and responsive testing.
- Accessibility audit and fixes.
- Security review and dependency scan.
- Performance profiling and query optimization.
- Database backup/restore drill.
- Error monitoring and alerting.
- Privacy policy, terms, support and deletion documentation.
- Staging smoke test and production rollback plan.
- Beta feedback mechanism and issue triage.
- Verify calculation models with domain review.
- Document known limitations and release notes.

## Acceptance
- Critical user journeys pass.
- No critical/high security defects remain open.
- No known cross-tenant data exposure.
- Backup restore succeeds.
- Calculation outputs pass approved fixtures.
- Monitoring and incident process exist.
- All release checklist items are signed off by product owner.
