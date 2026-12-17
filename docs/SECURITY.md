# Security notes (M12 review)

Scope: what was reviewed, what was verified by execution, and what remains open. This is an engineering review, not a penetration test or third-party audit.

## Controls in place (each has an automated test unless noted)

| Area             | Control                                                                                                                                                                                                                                                                                         |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Authentication   | Argon2-class password hashing, opaque server-side sessions (only a SHA-256 of the cookie token stored), session revocation on password change, rate-limited auth routes, generic login errors.                                                                                                  |
| Authorization    | Default-deny global session guard (a route-inventory test fails if any route is reachable without a session apart from the listed public ones); every query scoped by `ownerUserId`; foreign ids return 404; tests per resource family (decisions, scenarios, snapshots, journal, exports, AI). |
| CSRF             | Origin allowlist check on state-changing requests; cookies are HttpOnly, SameSite.                                                                                                                                                                                                              |
| Input validation | Shared zod schemas on every body/query; unknown keys rejected (`.strict()`); consistent 422 error format; Express default 100 kB JSON body limit.                                                                                                                                               |
| Data integrity   | Optimistic concurrency, immutable snapshots (DB trigger, verified again after restore drill), repeatable-read calculations, decimal-safe money.                                                                                                                                                 |
| Output           | Error bodies never contain stack traces; 5xx from unexpected errors are generic; CSV exports neutralise formula injection; downloads are `attachment`, `nosniff`, `no-store`.                                                                                                                   |
| Secrets          | Nothing secret in git (`git ls-files` checked); AI key and analytics salt come from env only and are never logged or echoed in config errors.                                                                                                                                                   |
| Web              | No `dangerouslySetInnerHTML`, no `localStorage`/`sessionStorage`, charts have table equivalents.                                                                                                                                                                                                |
| Optional AI      | Off by default; consent per user; daily cap; strict output schemas; no writes from AI endpoints; grounded explanations; operator-only provider URL (https or loopback), no redirects.                                                                                                           |
| Billing          | No webhook/checkout route exists; entitlements change only via verified normalised events; `BILLING_ENABLED=true` refused at startup.                                                                                                                                                           |
| Analytics        | Off by default; keyed-hash subject, day precision, whitelisted enum properties.                                                                                                                                                                                                                 |
| Abuse limits     | Auth rate limit, per-user calculation throttle (`COMPUTE_RATE_LIMIT_PER_MIN`), export hourly cap, AI daily cap, sweep/step limits in the engine.                                                                                                                                                |

## Dependency scan (`yarn npm audit --all --recursive`, 2026-12-17)

Before M12: 1 critical, 4 high. Actions: upgraded vitest 3→5 (clears the critical `tinypool` and the vitest/mocker advisories) and zod 3→4 (clears the high memory-exhaustion advisory in a runtime dependency). All suites still pass.

Remaining, all in build/dev tooling and none reachable from request handling:

- `effect` and `deepmerge-ts` (high) — pulled in by `@prisma/config`, used by the Prisma CLI for migrations, not by the running API. Upgrade path: Prisma 7 (major). Tracked as D-51.
- `glob`, `minimatch`, `node-abort-controller` (moderate) — `@nestjs/cli` build tooling.
- `whatwg-encoding` (deprecation notice) — jsdom, tests only. `eslint` 9.39.5 reported as unsupported.

Re-run the audit before every release; the checklist includes it.

## Open items (owner / later)

- **Security headers for the web app.** The API sets Helmet headers. The static web host must set its own; recommended in `docs/OPERATIONS.md` (CSP, `frame-ancestors 'none'`, `nosniff`, referrer policy, HSTS). Not verifiable locally.
- **Sign-up reveals whether an email is registered** (D-09, owner decision still open).
- **No external penetration test**, no fuzzing, no load test beyond the unit-level throttles.
- **Single-instance limiters.** Rate limits are in memory; they need a shared store before running more than one API instance.
- **Account export (GDPR-style data portability) is not built;** per-decision exports exist. Account deletion with a 30-day grace and permanent purge exists.
