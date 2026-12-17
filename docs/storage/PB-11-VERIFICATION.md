# PB-11 verification

**Historical R2 foundation verification.** See [Neon migration evidence](NEON-MIGRATION.md) for the live storage results and the remaining application integration gates.

## Recent work and baseline

- [PB-11](https://github.com/Aura-IV/Pasabuy/issues/11) is open and assigned to `rickysanglay`. [PR #15](https://github.com/Aura-IV/Pasabuy/pull/15) merged PB-04 and PB-12 into staging at `5a236ce`. The PB-12 npm 10 compatibility commit `4dc8948` and its [passing Actions run](https://github.com/Aura-IV/Pasabuy/actions/runs/49385862429) are intact.
- The clean local `r1xcz` was one commit behind staging and fast-forwarded from `4dc8948` to `5a236ce`. The final audit fetched again and confirmed staging still points to `5a236ce` and the remote developer branch still points to `4dc8948`.
- Reviewed the six PB-04 design documents, PB-12 test setup, the Next.js Node/server-only guidance, AGENTS.md and README.md, the env template, Drizzle schema and migration journal, manifests and lockfile, and the staging workflow. No authoritative PRD was found in the audited staging tree. PB-04's 29 proposed tables include `private_files`; staging still has only the placeholder `users` migration. No evidence parents, status profiles or dispute grants exist in its runtime schema.
- Newer auth work exists on `hazel-dev` in open [PR #16](https://github.com/Aura-IV/Pasabuy/pull/16). It includes a Better Auth session wrapper and teammate CI/test work. Staging has no merged auth integration. Coordinate the session bridge with PB-06 owner `hazelespiso`, and current roles, account status, and dispute grants with [PB-08](https://github.com/Aura-IV/Pasabuy/issues/8). These interfaces require review before exposing a route.
- Staging uses Next.js 16.5.1, Vitest 4.1.12 and Playwright 1.66.0. PB-11 declares AWS S3 client and presigner 3.1190.0, Sharp 0.35.6 (already used by Next.js), and `server-only` 0.0.1. Existing lockfile package versions and the PB-12 Linux esbuild placement remain intact.
- CI checks PRs into `main` and `staging`. Push-triggered checks cover `main` only. The post-merge staging gap is recorded separately. PB-11 leaves the workflow as-is.

## Final security audit

No unresolved Critical or High implementation defect was found within the server-only helper scope. Production activation has separate High integration gates.

| Severity | Classification                                 | Finding and disposition                                                                                                                                                                                                                                                                                                                                                                                                     |
| -------- | ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| High     | Integration dependency                         | Staging lacks verified session wiring, authoritative evidence and role data, dispute grants, and transactional metadata. Keep the service off public routes until these are available. Verify the final attachment lock/recheck and scoped reads under real database concurrency.                                                                                                                                           |
| High     | Integration dependency                         | Orphan reporting has a typed seam. Production still needs a durable candidate queue, inventory reconciliation, idempotency, grace periods, and retention/hold rules. Purge or delete real files only under the approved workflow.                                                                                                                                                                                           |
| Medium   | Confirmed defect, fixed                        | A stalled input stream and concurrent work had no local resource budget. Added a 10-second read deadline, two concurrent image pipelines per process, and a five-second cooperative Sharp processing budget. The native decoder also retains size and pixel limits. The regression exercises a stalled cancel, saturation, slot recovery, and the native timeout configuration.                                             |
| Medium   | Confirmed fidelity gap, mitigated              | Default JPEG and WebP encoders could reduce fine text detail. WebP normalization preserves decoded pixels and JPEG uses quality 95 with 4:4:4 chroma. Tests assert those properties and reject normalized output above 2 MiB. JPEG remains lossy and the team must approve readability and normalized copies before using them as financial evidence.                                                                       |
| Medium   | Confirmed reconciliation gap, fixed in helpers | A key alone did not give a reconciler independent proof of which request wrote the object. R2 now stores an opaque per-write marker and the candidate includes it. Bucket-lock conflicts are classified as existing-object conflicts and are excluded from cleanup. Tests verify R2 metadata, marker propagation, and conflict handling.                                                                                    |
| Medium   | Residual risk                                  | A 60-second signed GET is a bearer URL. Suspension prevents new signatures after a fresh authorized lookup. Existing signatures and downloads already in progress remain usable under provider rules. Binding response cache headers and controlling URL disclosure remain route responsibilities.                                                                                                                          |
| Low      | Reviewed design controls                       | Actual bytes, magic, decoded format, dimensions, and post-encoding size are checked. Re-encoding removes original metadata and trailing payloads. Original filenames do not determine paths or download headers. R2 conditional PUT prevents overwrites. Provider and repository errors are converted to safe codes. Fixture coverage verifies cross-account, stale authority, purge, signed expiry and uncertain outcomes. |
| Low      | Deployment validation pending                  | Node 22 and Linux x64 native artifacts are present in the lockfile. The Windows Next.js production build and Linux x64 resolution check passed. The native addon still needs a deployed Linux Node runtime smoke test; the current build has no public route importing it.                                                                                                                                                  |

The resource bounds are per process. Public deployment requires load testing, routing deadlines, distributed rate limits and quotas. Confirm the proposed 2 MiB input/output limit, supported formats, normalized evidence fidelity, PDF policy, and operational retention with the team. See [Sharp output and timeout options](https://sharp.pixelplumbing.com/api-output/) and [R2 conditional writes](https://developers.cloudflare.com/r2/api/s3/conditional-operations/).

### Dependency audit

`npm audit` reported zero Critical or High findings and four Moderate entries traced to the pre-existing Drizzle Kit and legacy esbuild toolchain. No audit entry was reported for the PB-11 packages. Sharp uses the same resolved copy as Next.js. AWS SDK packages declare Node 20 or newer; Sharp declares Node 20.9 or newer and the lockfile includes Linux x64 Sharp and libvips artifacts. npm 10.9.9 installs the unchanged lockfile, preserving PB-12's esbuild entries.

## Acceptance criteria

| Issue criterion                                            | Status               | Evidence                                                                                                                                                                                                 |
| ---------------------------------------------------------- | -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Provider chosen and free-tier limits documented            | Verified design      | [Provider comparison](STORAGE_PROVIDER_DECISION.md) covers four options, billing, overages, access models and the 2027 R2 change. R2 Standard selected conditional on approval.                          |
| Authorized upload validates input and stores an object key | Passed with fixtures | Source restricts format, bytes and image dimensions, generates opaque keys, uses conditional private writes and hands metadata to the PB-04-shaped repository. No runtime PostgreSQL writes were tested. |
| Authorized download verifies ownership and role            | Passed with fixtures | Tests deny cross-account, suspended, unauthorized admin, invalid and purged evidence before signing. The real SDK generated a 60-second GET signature locally with synthetic keys.                       |
| Proof and receipt privacy confirmed                        | Live check pending   | No public file endpoint or ACL and no public URL in upload responses. Verify actual bucket settings and unsigned denial after approved setup.                                                            |
| Unauthorized users cannot access another user's file       | Passed with fixtures | Both customer and shopper cross-account cases returned 404 and never called the storage adapter. Authoritative auth/database integration remains pending.                                                |

## Verification commands and results

| Command or check                                                          | Result                                                                                                                                             |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm ci` on Node 22.24.0 and npm 10.9.9                                   | Passed, 623 packages installed. npm reported four moderate audit entries present at the baseline and the existing ESLint peer warnings.            |
| `npm run lint`, `npm run format:check`, `npm run typecheck`               | Passed. TypeScript target remains unchanged.                                                                                                       |
| `npm test`                                                                | 57 passed across four files. PB-11 adds 22 validation, 24 authorization/service and 7 R2 adapter tests. All four existing class-name tests passed. |
| `npm run build`                                                           | Passed. The existing homepage and not-found page remain static.                                                                                    |
| `npx playwright install chromium`, then `npm run test:e2e` with `CI=true` | Installer succeeded. One existing Chromium homepage smoke test passed against the production build.                                                |
| `git diff --check` and `actionlint .github/workflows/ci.yml`              | Passed.                                                                                                                                            |
| Scope and credential review                                               | No staged files, real credential values, generated artifacts, migrations, or application route changes.                                            |

No cloud calls were used in the automated tests. Normal CI uses synthetic input and mocks. No subscription, environment changes, live storage reads or writes, or shared database migrations were performed.

An isolated npm 10.9.9 `npm ci --os=linux --cpu=x64 --dry-run --ignore-scripts --no-audit --no-fund` also passed. This checks lockfile resolution for the runner architecture. The Linux workflow itself has not run for PB-11.

## Proposed Git handoff

- Commit — `[PB-11] Implement secure private file storage`
- PR title — `[PB-11] Implement secure private file storage and authorized access`
- Base — `staging`. Source — `r1xcz`.

### Proposed PR description

Adds server-only helpers for validated private image uploads and authorized short-lived R2 downloads. Uses the PB-04 metadata contract with a dependency-injected repository and trusted session. Documents provider pricing, setup, access rules and cleanup. All 57 local unit tests and the existing Chromium smoke test passed. Live bucket privacy, authorization integration, and database persistence await approval and integration. Refs #11.
