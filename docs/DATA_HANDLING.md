# What the app stores and sends (facts for a privacy notice)

This is a factual inventory written from the code. It is **not** a privacy policy or terms of service: those need the owner's legal review for the markets served (D-54). Nothing here is legal advice.

## Stored in the database

- Account: email, password hash, display name, locale, timezone, preferred currency, consent flag for AI, timestamps.
- Sessions: hash of the cookie token, timestamps, coarse client info as implemented in M02.
- Decisions and everything under them: titles, descriptions, options, factors, assumptions (values, status, optional source description and notes), scenarios, immutable calculation snapshots, chosen option and rationale, next steps, reviews.
- Audit events: action names and ids, no text content.
- Exports: the generated file for 24 hours, then deleted.
- Entitlement grants and billing event ids (no payment details; no payments exist yet).
- AI usage counts per user and feature (no prompts or answers).
- Analytics events only if enabled: pseudonymous subject, event name, day, whitelisted enum values.

## Sent elsewhere

- Nothing, by default. No third-party scripts, fonts, analytics or error reporting are loaded by the web app.
- If the operator enables AI **and** the user opts in: for the specific action they click, the text they typed or the decision's titles/descriptions/option and factor names, or calculation figures for an explanation, go to the operator's configured provider. Never the email, notes, source descriptions or decision rationale.
- If an email provider is configured later: the recipient address and the message.

## Browser storage

- One HttpOnly session cookie. No localStorage/sessionStorage.

## Retention

- Deleted decisions: purged after `DECISION_RETENTION_DAYS` (30). Deleted accounts: after `ACCOUNT_RETENTION_DAYS` (30). Exports: `EXPORT_TTL_HOURS` (24). Backups: per the operator's schedule (not defined yet). Logs: per the platform (not defined yet).
