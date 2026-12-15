# PB-08 verification

**Authorization foundation complete. Authoritative session and database integration are pending.**

## Staging reconciliation

PB-06 merged into staging at `425832b`. The reconciled branch preserves the Better Auth implementation and migrations, the PB-08 authorization foundation, and PB-11 private storage. A single Vitest configuration discovers both `src` and `tests/unit` suites. CI applies the existing migrations to a disposable PostgreSQL service before running the PB-06 registration, login, and logout integration tests alongside the other suites.

PB-06 session tests verify the authentication provider against an isolated database. The PB-08 profile, role, and resource authorization adapters, live Proxy and protected routes, and PB-11 metadata and R2 integration remain follow-up work.

## Repository audit and baseline

- [Issue #8](https://github.com/Aura-IV/Pasabuy/issues/8) is open. Local and remote `r1xcz` were aligned at `2d15107`. After fetching, `origin/staging` was at `5a236ce`, the PB-04/PB-12 merge, and is an ancestor of `r1xcz`. No branch integration was needed.
- [PB-11 PR #17](https://github.com/Aura-IV/Pasabuy/pull/17) is open and targets staging. The existing PB-11 commit and [passing remote run](https://github.com/Aura-IV/Pasabuy/actions/runs/49543522735) are intact. PB-08 is unstaged. A future push from this branch would add PB-08 to PR #17 until that PR is resolved or the team approves a combined scope.
- Reviewed PB-04's ERD, dictionary, integrity and lifecycle rules, design decisions, rollout plan and verification report; AGENTS.md, runtime schema, migration history, current env template, test configs and workflow. No authoritative PRD was found in the checkout. Staging contains the placeholder UUID users schema, without profiles, shopper applications or authority grants.
- [PB-06 PR #16](https://github.com/Aura-IV/Pasabuy/pull/16) is open and unmerged at the audit. Reviewed the branch's schema, auth config and session/client helpers, route handlers, validators, migrations, tests, environment and CI. The proposal uses UUIDs for auth identity, keeps authority fields out of auth users, and adds migrations 0001–0003. The email registration handler forwards only name, email and password. Neither that handler nor the provider setup provisions the PB-04 customer profile. The branch includes a provider catch-all and optional Google OAuth, so the production provisioning hook must cover all entry points.
- PB-06 modifies the same dependency manifests and env template as PB-11. It also adds a Vitest config with a different discovery pattern, adds auth tests using `TEST_DATABASE_URL`, changes the homepage expectation and alters workflow environment inputs. Reconcile test discovery, lockfile and CI variables jointly when #16 lands so PB-12 and PB-11 tests keep running. The PB-06 branch was inspected read-only. Its integration tests were not executed for this task.

## Acceptance criteria

| Criterion                                                    | Result                                                                                                                                                                                                                        |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Define customer, shopper and admin roles                     | Implemented and fixture-tested, including an active profile requirement and approved shoppers.                                                                                                                                |
| Protect authenticated and role-restricted Next.js routes     | Reusable preflight and leaf-page contracts passed fixture tests. A live `src/proxy.ts` and protected application leaves await the provider and pages.                                                                         |
| Reusable authorization for Route Handlers and Server Actions | Implemented with typed failures, scoped resource resolution and guarded execution. Fixture tests exercised direct calls.                                                                                                      |
| Return 401 and 403 appropriately                             | Fixture-tested. Missing/invalid/revoked sessions and expiry return 401. Ineligible profiles and role mismatch return 403. Missing or out-of-scope resources return 404, and authorization infrastructure failures return 503. |
| Test role boundaries and resource ownership                  | Fixture-tested for all three roles. Actual Better Auth sessions, database ACLs, transactional race behavior and protected browser navigation remain pending.                                                                  |

## Final security audit

Reviewed all 13 original PB-08 files and added `session.ts` to keep actor issuance private to verified session/profile checks. PRs #16 and #17 remained open on recheck. PB-11 commit `2d15107` and the existing dependency, workflow and migration files are unchanged.

| Severity | Classification                         | Finding and disposition                                                                                                                                                                                                                                                                                                                                            |
| -------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| High     | Confirmed helper defect, fixed         | A structurally matching object could be accepted as an actor by page or evidence helpers. Verified actors now carry a compile-time brand, are frozen and are recognized by object identity. The PB-11 bridge separately verifies the intended requester ID. Fixtures reject forged, copied, mutated and cross-user contexts. No deployed route exposed the defect. |
| High     | Confirmed helper defect, fixed         | Higher-priority CDN headers could override the generic no-store header. Protected API success, denial and preflight responses now set private no-store on browser and CDN-specific controls. Test coverage supplies public headers and verifies that all are overridden. [Vercel header priority](https://vercel.com/docs/caching/cache-control-headers)           |
| Medium   | Confirmed route guard edge case, fixed | Case variants could skip the preliminary restriction. Matching now applies the same rules to case variants. Nested rules intersect, ambiguous paths fail closed at the protected leaf, and login remains a fixed relative redirect.                                                                                                                                |
| Low      | Confirmed fallback defect, fixed       | An unexpected authorization error code could omit a response status. The code is checked against the safe error catalogue and falls back to a generic 503.                                                                                                                                                                                                         |
| High     | Integration dependency                 | Session revocation, eligibility, current approval, scoped grants and ownership need authoritative PB-06 and database adapters. The runtime brand guards object provenance; it does not verify that an adapter used an uncached database lookup or that a previously issued snapshot is still current.                                                              |
| High     | Integration dependency                 | Sensitive writes need the documented transaction-level session recheck and concurrency protocol for the affected profile, approval/grant and resource rows. Real protected routes, Proxy wiring, OAuth provisioning and isolated integration tests remain pending.                                                                                                 |

The fixture audit also verified horizontal and vertical denial, unchanged PB-11 purge, association and lifecycle checks, fresh administrative grant lookups, and denial before direct API and action execution. No unresolved Critical or High implementation defect remains in the server-only foundation.

## Commands and results

- `npm ci` on Node 22.24.0 and npm 10.9.9 passed with 623 installed packages. Manifests and lockfile are unchanged.
- Lint, format check, typecheck, production build, and Git diff checks passed. CI configuration is unchanged.
- `npm test` passed **129 tests in seven files**, including **72 PB-08 tests**: 34 auth/policy/entry-point cases, 32 route cases, and six PB-11 bridge cases. The final audit added eight regression cases and extended the cache-header test. All 53 PB-11 and four PB-12 tests passed.
- `npm run test:e2e` with `CI=true` passed the existing Chromium production homepage smoke test.
- `npm audit` reported four pre-existing Moderate entries from the legacy Drizzle Kit/esbuild chain and zero High or Critical findings. No dependency was added. Normal tests used no production credentials. No migrations or live Neon/R2 calls were made.

## Proposed combined PR #17 update

**Title** — `[PB-08, PB-11] Centralized authorization and secure private file storage`

### Summary

Adds server-only private evidence storage and centralized authorization for Pasabuy. PB-11 follows the PB-04 database design and PB-12 testing infrastructure. PB-08 supplies verified-actor, permission and record-scope guards for future routes. No production-accessible evidence endpoint is introduced.

### PB-11 — Private file storage

- R2 private objects, unique server-generated keys, conditional writes, and 60-second signed GETs.
- Bounded JPEG, PNG and WebP validation, normalization and metadata removal, with body, native processing and per-process concurrency limits.
- Evidence ownership, lifecycle and scoped review checks. Upload compensation and reconciliation by object key and per-write marker.
- Provider pricing, secure setup, security constraints and verification documentation.
- Original [Ubuntu CI run](https://github.com/Aura-IV/Pasabuy/actions/runs/49543522735) passed clean installation, lint, format, typecheck, 57 unit tests, build, Chromium installation and one homepage smoke test. The PB-11 credential scan found no matches. No PB-11 dependency advisory was reported.

### PB-08 — Authorization foundation

- Server-verified identity and current account eligibility, with customer, approved shopper and explicitly scoped administrative permissions.
- Frozen, runtime-verified actors and a requester-bound bridge preserving PB-11 evidence checks.
- Reusable page, API and Server Action guards, using fixed login redirects, nested role checks, controlled errors and private cache headers.
- Node 22.24.0 and npm 10.9.9 clean install, lint, format check, typecheck, build and Git diff checks passed. **129 unit tests** and **one Chromium homepage smoke test** passed locally. The four moderate Drizzle Kit/esbuild findings are pre-existing. Combined remote CI remains pending.

### Outstanding integration

- Approve R2 billing and activate a development bucket. Verify unsigned denial and authorized downloads. Approve evidence readability and retention.
- Integrate Better Auth sessions and revocation with authoritative role, status, approval and grants. Reconcile UUID versus text IDs and provision a fixed customer profile for email and OAuth signup.
- Implement transactional metadata and authorization rechecks and durable reconciliation, then verify actual Next.js Proxy, protected routes and permission enforcement on an approved isolated integration environment.

Refs #8

Refs #11
