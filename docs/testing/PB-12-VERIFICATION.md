# PB-12 verification

**PB-12 local verification complete. Remote CI is tracked on PR #15.**

## Baseline and repository audit

- [PB-12](https://github.com/Aura-IV/Pasabuy/issues/12) is open and assigned to `rickysanglay`. Its dependency, [PB-01](https://github.com/Aura-IV/Pasabuy/issues/1), remains open. [PR #14](https://github.com/Aura-IV/Pasabuy/pull/14) merged the Next.js scaffold, lint, format, typecheck, and build workflow used by PB-12.
- The open [PR #15](https://github.com/Aura-IV/Pasabuy/pull/15) targets `staging` from `r1xcz` and is approved to carry both PB-04 and PB-12. This confirmed workflow supersedes the initial `main` exception recorded in the historical PB-04 handoff. The database design and migration history are preserved.
- Reviewed AGENTS.md, README.md, package and lock files, TypeScript paths, Next.js settings and installed testing guides, ESLint, Prettier, CI, Git ignores, the environment template, the App Router homepage/layout and button, and the shared class-name utility. The baseline had no test scripts or direct testing dependencies.
- The inspected project used Next.js 16.5.1, React 19.3.1, TypeScript 5.9.3, and Node 22 in Actions. Vitest 4.1.12 supports the existing Node types and uses Vite's native TypeScript path support. Playwright 1.66.0 supports Node 20+ and ran on Node 22.24.0 and 26.13.1. No DOM or coverage dependencies are needed for these tests.

## Acceptance criteria

| PB-12 criterion                                         | Evidence and status                                                                                                                                  |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vitest supports TypeScript aliases and a passing sample | Passed locally. Four Node tests import `cn` from `@/lib/utils` and verify conditional classes, omitted values, conflict resolution, and empty input. |
| Playwright has a base URL and a passing E2E smoke test  | Passed locally in Chromium with both the dev server and the production build. The production run used a custom loopback port.                        |
| Required npm scripts exist                              | `npm test` runs Vitest once and `npm run test:e2e` runs Playwright. Both passed locally.                                                             |
| CI runs Vitest and Playwright on PRs                    | Configured for PRs into `main` and `staging`. actionlint passed. GitHub Actions execution for PB-12 is pending.                                      |

## Commands and results

| Command or check                                                                                  | Observed result                                                                                                                           |
| ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `npm ci --no-audit --no-fund`                                                                     | Passed and installed 592 packages. npm reported existing ESLint peer and esbuild install-script warnings.                                 |
| `npx playwright install chromium`                                                                 | Exited 0. Chromium subsequently launched and passed the smoke test.                                                                       |
| `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm run build`                      | All passed. Next.js generated the two baseline static routes.                                                                             |
| `npm test` on Node 22.24.0                                                                        | Four tests passed in one file.                                                                                                            |
| `npx vitest list` and `npm run test:e2e -- --list`                                                | Vitest listed four unit tests; Playwright listed one browser test. There was no cross-discovery.                                          |
| `npm test -- tests/unit/pb12-expected-failure.test.ts`                                            | A temporary incorrect assertion failed with exit code 1. The temporary test was removed.                                                  |
| Final Vitest and Playwright failure checks                                                        | Both temporary assertions returned exit code 1. Playwright captured a screenshot and trace. Both temporary tests were removed.            |
| `npm run test:e2e`                                                                                | One Chromium test passed against `next dev` on port 3100.                                                                                 |
| `npm run test:e2e` on Node 22.24.0 with `CI=true` and `PLAYWRIGHT_BASE_URL=http://127.0.0.1:3101` | One Chromium test passed against `next start` using the existing build. Both managed ports were available for rebinding after their runs. |
| `actionlint .github/workflows/ci.yml`                                                             | Passed using actionlint 1.7.12. Linux system dependency installation and GitHub artifact upload still need a remote run.                  |
| `git diff --check`, staged scope review, and `git check-ignore -v`                                | Passed. Only PB-12 paths were staged for the commit. Coverage, Playwright report, and test-result paths are ignored.                      |

The smoke route and unit utility are database-independent. Playwright uses a private loopback server and clears its database URLs. Test assertions contain only synthetic input and baseline application content. No Neon access or migrations were used. CI keeps the original job name and baseline checks, builds once, and retains browser failure reports for seven days.

The final dependency audit identified newly reported Vitest advisories. Updating Vitest and its matching mocker to 4.1.12 cleared the PB-12 findings. The remaining four moderate audit entries were also present in the PB-04 baseline.

The first combined Actions run stopped at `npm ci` because npm 10 expected additional esbuild lockfile entries. Regenerating the lockfile with npm 10.9.9 added those entries without changing existing package versions. A clean npm 10.9.9 install with Linux x64 package selection and install scripts disabled passed locally. The full Linux runtime check is tracked on the PR.

## Remaining work

- Review the combined [PR #15](https://github.com/Aura-IV/Pasabuy/pull/15) and its GitHub Actions results against `staging`.
- If the first run passes, failure artifact uploads remain unexercised on GitHub until a browser test fails.

## Git handoff

- Commit — `[PB-12] Configure Vitest, Playwright, and CI`
- Existing PR — [#15](https://github.com/Aura-IV/Pasabuy/pull/15). Base — `staging`. Compare — `r1xcz`.

### PB-12 summary for the existing PR

**Summary** — Establishes unit and browser testing infrastructure for Pasabuy.

**Changes Included** — Adds Vitest with TypeScript path resolution and four tests for the shared class-name utility. Adds managed Chromium smoke testing for the public homepage. Extends GitHub Actions with both test suites and failure diagnostics while preserving the existing checks.

**Open Items** — Review the integration PR and verify the first remote CI run.

**Checklist**

- [x] Unit tests and Chromium smoke test passed locally
- [x] Lint, formatting, typecheck, build, and workflow validation passed
- [ ] GitHub Actions run verified

Refs #12
