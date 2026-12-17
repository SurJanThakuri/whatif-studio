# Operations runbook (draft for the first deployment)

Nothing here has been run against a real hosting environment: no staging or production exists yet. Everything below marked **verified** was executed locally against the Docker Postgres.

## Deploy shape

- `apps/api`: Node 24, `node apps/api/dist/main.js`, needs PostgreSQL 17 and the env vars in `.env.example`. Run `prisma migrate deploy` (never `migrate dev`) before starting a new version.
- `apps/web`: static files from `yarn build` (`apps/web/dist`), served from the same site as the API under `/api` (cookies are same-site; CORS allows only `WEB_ORIGIN`). Set `TRUST_PROXY=true` only behind a trusted proxy.
- Production refuses `EMAIL_TRANSPORT=console`: an email provider must be chosen first (D-10).
- Health: `GET /api/v1/health/live` (process), `GET /api/v1/health` (app + database, 503 when the DB is down). Point the platform's liveness/readiness checks there.

### Recommended headers for the static web host

```
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
Strict-Transport-Security: max-age=31536000; includeSubDomains
```

`'unsafe-inline'` for styles is needed by the chart library; scripts stay strict. Verify after the first deployment.

## Backups and restore — **verified locally**

Drill run 2026-12-17 against the Docker Postgres: `pg_dump -Fc` of the test database (2,394 users, 1,727 decisions, 2,455 snapshots, 8,821 assumptions, plus exports, grants and usage rows) restored with `pg_restore` into a scratch database; every table row count matched, all 9 migrations present, and the snapshot immutability trigger still rejected an UPDATE. Scratch database dropped afterwards.

Repeat on the real system:

1. `pg_dump -Fc -d <db> -f backup.dump` (schedule at least daily; keep off the database host).
2. `createdb restore_check && pg_restore -d restore_check --no-owner backup.dump`
3. Compare counts for `users`, `decision_spaces`, `scenario_snapshots`; run `select count(*) from _prisma_migrations`; try `update scenario_snapshots set model_id=model_id` and expect `rows are immutable`.
4. Drop the scratch database. Record date and result in the release checklist.

Backups contain personal data: encrypt at rest, restrict access, and age them out. Deleted accounts are purged from the live database after `ACCOUNT_RETENTION_DAYS`, but remain in older backups until those expire — say so in the privacy notice.

## Monitoring and alerts (to configure; none is connected yet)

The API writes one structured JSON line per request (no bodies, no query strings, a request id) and warns/errors with request ids. Ship stdout to the platform's log service and alert on:

- health endpoint non-200 for 2+ minutes;
- 5xx rate above 2% over 5 minutes (count log lines with `level":"error"`);
- log lines with code `AI_UNAVAILABLE` or `AI_TIMEOUT` rising (optional AI only);
- database disk or connection saturation (platform metric);
- backup job failure or no successful backup in 26 hours.
  An error-monitoring service (e.g. Sentry) is not integrated; adding one is a vendor/privacy decision (D-52). If added, scrub request bodies and user text.

## Rollback

Application: redeploy the previous build; it is stateless. Migrations are forward-only: before a release that changes the schema, take a backup, make the migration additive where possible, and keep the previous version compatible with the new schema for one release so rollback needs no down-migration. If a migration must be undone, restore from the pre-release backup (data written since is lost — decide explicitly).

## Incident process (minimum)

1. Declare, note the time, assign one person to lead and one to communicate.
2. Contain: disable the affected feature by flag (`AI_ENABLED=false`, `DEFAULT_PLAN`, `ANALYTICS_ENABLED=false`), or take the API offline; the data stays safe in Postgres.
3. Use request ids from user reports to find the log lines.
4. If personal data may have been exposed, the owner decides on notification obligations for the markets served.
5. Write down cause, fix and prevention in `docs/DECISIONS_AND_OPEN_QUESTIONS.md` or an incident file.

## Support and deletion

Users can change their password, delete their account (30-day grace, then permanent), and delete or archive decisions (30-day recovery window for deletion). Exports expire after 24 hours. A support contact address and a beta feedback channel have not been chosen (D-53).
