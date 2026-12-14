import { defineConfig, devices } from "@playwright/test";

const ci = Boolean(process.env.CI);
const baseURL = new URL(process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3100");

if (baseURL.href !== `http://127.0.0.1:${baseURL.port}/` || !baseURL.port || baseURL.port === "0") {
  throw new Error("PLAYWRIGHT_BASE_URL must be an HTTP loopback origin with a usable port.");
}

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
      DATABASE_URL: "",
      DATABASE_URL_UNPOOLED: "",
    },
  },
});
