# Pasabuy testing guide

Use Node.js 22.12 or later on the Node 22 release line to match CI. The repository lockfile supplies the test runners. Install dependencies and the Playwright Chromium build before running the suites.

When updating the lockfile, use npm 10 to match the GitHub Actions runner's dependency resolution.

```sh
npm ci
npx playwright install chromium
npm test
npm run test:e2e
```

On a Linux machine that needs Chromium system libraries, use `npx playwright install --with-deps chromium`. Normal Next.js build and dev startup also need access to the existing Google Fonts downloads.

## Unit tests

Place unit tests under `tests/unit/` as `*.test.ts` or `*.test.tsx`. Vitest runs once in Node and reads TypeScript paths from `tsconfig.json`, including `@/`. Import production behavior through its ordinary entry point and use deterministic inputs that cover success, invalid or omitted data, and boundaries where applicable. Run one file with `npm test -- tests/unit/class-names.test.ts`. Use `npx vitest` for interactive watch mode. Coverage is optional and has no provider or threshold configured.

The current Node suite covers the shared `cn` export. Add a DOM environment for a component test only when needed. Use browser tests for async App Router components, navigation, and behavior that needs a real browser.

## Browser tests

Place browser tests under `tests/e2e/` as `*.spec.ts`. Prefer role, name, and label locators and Playwright's waiting assertions. Browser smoke tests should use controlled, application-owned pages and synthetic data. The current smoke test opens the public homepage and verifies the HTTP result, title, main heading, documentation link, and uncaught browser errors.

Playwright starts a fresh local Next.js process on `http://127.0.0.1:3100` and cleans it up when the run ends. Free that port or set `PLAYWRIGHT_BASE_URL` to another HTTP loopback origin with an explicit port, such as `http://127.0.0.1:3101`. CI builds once before E2E, then Playwright starts the production build. To reproduce CI locally, build first and run E2E with `CI=true` in the shell environment.

- Open the latest HTML report with `npx playwright show-report`.
- Run an interactive session with `npm run test:e2e -- --ui` or launch a visible browser with `npm run test:e2e -- --headed`.
- Inspect failure screenshots and traces in `test-results/` or through the HTML report. Git and Prettier ignore both output directories.

## Test isolation and CI

The current suites require no database, user credentials, or customer data. The Playwright server binds to loopback, starts its own process, and clears the app's two database URL variables. The homepage has no database dependency. Keep future tests away from production and shared Neon branches.

For a future database integration suite, require a dedicated test-only URL and fail closed before connecting or applying migrations unless the target matches an explicitly permitted disposable database. Provision isolated PostgreSQL with least-privilege credentials, use synthetic fixtures, and reset only that suite's disposable test state. Keep database integration tests separate from the default unit and smoke suites.

GitHub Actions runs on pushes to `main` and pull requests into `main` or `staging`. One job installs dependencies, checks lint and formatting, typechecks, runs Vitest, builds Next.js, installs Chromium and its system dependencies, and runs Playwright. CI uses one browser worker and one retry. Browser failure diagnostics are uploaded for seven days. Keep new test files and fixture changes with the vertical slice that owns the behavior.

See the [Playwright web server documentation](https://playwright.dev/docs/test-webserver) and [Playwright CI guide](https://playwright.dev/docs/ci).
