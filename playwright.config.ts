import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { defineConfig, devices } from "@playwright/test";

const ci = Boolean(process.env.CI);
const baseURL = new URL(process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3100");

if (baseURL.href !== `http://127.0.0.1:${baseURL.port}/` || !baseURL.port || baseURL.port === "0") {
  throw new Error("PLAYWRIGHT_BASE_URL must be an HTTP loopback origin with a usable port.");
}

const testDatabase = process.env.PB10_E2E_DATABASE_URL;
if (testDatabase) {
  const url = new URL(testDatabase);
  if (
    url.protocol !== "postgresql:" ||
    url.hostname !== "127.0.0.1" ||
    url.pathname !== "/pasabuy_test" ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      "PB10_E2E_DATABASE_URL must use the disposable loopback pasabuy_test database.",
    );
  }
}

const testMailDirectory = testDatabase
  ? (process.env.PB06_TEST_MAIL_DIRECTORY ??= mkdtempSync(join(tmpdir(), "pasabuy-mail-")))
  : "";

export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: "**/*.spec.ts",
  forbidOnly: ci,
  retries: ci ? 1 : 0,
  workers: ci ? 1 : 2,
  timeout: 30_000,
  globalTimeout: 5 * 60_000,
  reporter: [["line"], ["html", { open: "never" }]],
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  use: {
    baseURL: baseURL.origin,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: {
    command: `npm run ${ci ? "start" : "dev"} -- --hostname 127.0.0.1 --port ${baseURL.port}`,
    url: baseURL.origin,
    timeout: 120_000,
    reuseExistingServer: false,
    stdout: "pipe",
    stderr: "pipe",
    env: {
      PB06_TEST_MAIL_DIRECTORY: testMailDirectory,
      DATABASE_URL: testDatabase ?? "",
      ...(testDatabase ? { BETTER_AUTH_URL: baseURL.origin } : {}),
      DATABASE_URL_UNPOOLED: "",
    },
  },
});
