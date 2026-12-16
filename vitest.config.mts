import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    environment: "node",
    include: ["tests/unit/**/*.test.{ts,tsx}", "src/**/*.test.{ts,tsx}"],
    exclude: [...configDefaults.exclude, "tests/e2e/**", ".next/**"],
    testTimeout: 15_000,
    hookTimeout: 15_000,
  },
});
