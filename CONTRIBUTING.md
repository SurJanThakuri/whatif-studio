# Contributing

- Use **Yarn only** (never `npm`). See `docs/DEVELOPMENT_GUIDE.md`.
- `docs/WHATIF_STUDIO_MASTER_IMPLEMENTATION_SPEC.md` is the source of truth. Do not simplify or replace it.
- Work milestone by milestone (`docs/IMPLEMENTATION_STATUS.md`). A milestone is complete only when its acceptance criteria and tests pass.
- Record deviations and open questions in `docs/DECISIONS_AND_OPEN_QUESTIONS.md`.
- Never commit secrets or populated `.env` files.
- AI features are optional and disabled by default (`AI_ENABLED=false`); core flows must never depend on them.
