# Release checklist

Sign-off column is for the product owner. "Done" means executed and recorded here; nothing is ticked on trust.

| #   | Item                                                        | Status                 | Evidence / next action                                                                                                      |
| --- | ----------------------------------------------------------- | ---------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| 1   | format, lint, typecheck, build                              | done 2026-12-17        | `yarn format:check && yarn lint && yarn typecheck && yarn build`                                                            |
| 2   | Unit/integration tests                                      | done 2026-12-17        | engine 45, contracts 6, validation 14, api 206, web 73                                                                      |
| 3   | E2E critical journey (real Edge)                            | done                   | `e2e/career-slice.spec.ts`                                                                                                  |
| 4   | Automated accessibility audit (axe, WCAG A/AA)              | done                   | `e2e/accessibility.spec.ts`: landing, auth, onboarding, dashboard, new decision, all workspace tabs, settings, phone widths |
| 5   | Manual accessibility (keyboard, screen reader, zoom 200%)   | **open**               | Not done; needs a human with a screen reader                                                                                |
| 6   | Cross-browser                                               | **open**               | Only Edge (Chromium) was run. Firefox and Safari/WebKit untested                                                            |
| 7   | Dependency scan, no critical/high in runtime deps           | done                   | `docs/SECURITY.md`; two highs remain in Prisma CLI tooling (D-51)                                                           |
| 8   | Security review                                             | partly                 | Engineering review only; no external pen test                                                                               |
| 9   | Backup/restore drill                                        | done locally           | `docs/OPERATIONS.md`; repeat on real infrastructure                                                                         |
| 10  | Cross-tenant tests                                          | done                   | per resource family, plus route inventory                                                                                   |
| 11  | Calculation verification                                    | partly                 | Engine fixtures are hand-computed; **domain/finance expert review not done** (owner)                                        |
| 12  | Monitoring, alerting, incident process                      | documented only        | nothing connected (D-52)                                                                                                    |
| 13  | Staging smoke test, rollback plan                           | **open**               | no staging exists; rollback documented                                                                                      |
| 14  | Privacy policy, terms, support contact                      | **open**               | `docs/DATA_HANDLING.md` has the facts; texts need legal review (D-54)                                                       |
| 15  | Beta feedback channel and triage                            | **open**               | owner decision (D-53)                                                                                                       |
| 16  | Email provider for password reset / verification            | **open**               | D-10; production refuses console transport                                                                                  |
| 17  | Sign-up email enumeration decision                          | **open**               | D-09                                                                                                                        |
| 18  | Payments                                                    | intentionally disabled | D-47                                                                                                                        |
| 19  | Owner decisions listed in `DECISIONS_AND_OPEN_QUESTIONS.md` | **open**               | D-09, 10, 11/15, 19, 22, 29, 30, 32, 37, 39, 42/43, 44, 45–54                                                               |

- [ ] Choose an SMTP provider, set `EMAIL_TRANSPORT=smtp`, `SIGNUP_MODE=verify`, configure SPF/DKIM/DMARC, and send a real test message (D-55).

- [ ] Set `VITE_OPERATOR_NAME` and `VITE_SUPPORT_EMAIL` (dedicated mailbox) before building the web app, and check someone reads it (D-56).
- [ ] Have the privacy notice and terms reviewed for the markets served; update them when providers change (D-56).
