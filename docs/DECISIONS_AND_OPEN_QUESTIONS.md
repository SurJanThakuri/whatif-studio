# Decisions & Open Questions

Locked product decisions and the launch-time confirmation list are in the master spec (section "Decisions & Open Questions"). This file records implementation-time decisions and conflicts.

## Recorded decisions

| ID   | Topic                                           | Decision                                                                                                                                                                                                                                                                                              | Status                           |
| ---- | ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| D-01 | M07.5 "Product Validation & Calculation Review" | Not defined in the master spec's milestone plan or files. Plan: treat as a gate after M07 — domain review of golden fixtures for all three models, a written formula-review checklist in `docs/CALCULATION_REVIEW.md`, and confirmation that the critical vertical slice works. No new product scope. | Open — confirm scope with owner  |
| D-02 | "Revision 1.1 normative refinements"            | The supplied spec contains no section labelled Revision 1.1. Proceeding on the spec as supplied. If a separate revision file exists, please supply it.                                                                                                                                                | Open                             |
| D-03 | Node version                                    | Local Node is v24.22.1; the spec requires a pinned LTS. Pin the `.nvmrc`/`engines` to the major that is actually LTS and installed; verify at M01.                                                                                                                                                    | Decide in M01                    |
| D-04 | Local database                                  | Docker Compose Postgres is the documented path. A local PostgreSQL 18 service also runs; use a separate port/db for Compose to avoid clashing. No credentials were inspected or assumed.                                                                                                              | Decide in M01                    |
| D-05 | AI                                              | `AI_ENABLED=false` by default; no provider, key or paid call. Only a provider-independent adapter interface plus a deterministic template-based explainer ship.                                                                                                                                       | Locked by owner                  |
| D-06 | Auth strategy                                   | Safe default: email/password, Argon2id, HttpOnly SameSite cookie sessions with CSRF protection, no OAuth. Email provider is a console/log adapter in dev.                                                                                                                                             | Proposed for M02; owner may veto |
| D-07 | Money arithmetic                                | Decimal strings at API boundary; engine uses a decimal library (e.g. `decimal.js`) — the one justified new dependency.                                                                                                                                                                                | Proposed for M05                 |
| D-08 | Payments                                        | Disabled; adapter interface and entitlements only (M11).                                                                                                                                                                                                                                              | Per spec                         |

## Open questions for the product owner (non-blocking now)

1. Supported initial currencies and locale coverage; is NPR formatting needed at launch? (spec question 3–4)
2. Email verification and transactional email provider (needed before public launch).
3. Retention and deletion schedule for soft-deleted data.
4. Offline editing scope: read-only offline vs queued drafts.
5. Whether to supply Revision 1.1 and M07.5 details (D-01, D-02).
