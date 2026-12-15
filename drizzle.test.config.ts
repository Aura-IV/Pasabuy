import { config } from "dotenv";
import { defineConfig } from "drizzle-kit";

config({ path: ".env.local" });

// Use the direct connection to the Neon test branch.
const url = process.env.TEST_DATABASE_URL_UNPOOLED;

if (!url) {
  throw new Error("Set TEST_DATABASE_URL_UNPOOLED in .env.local");
}

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: { url },
  strict: true,
  verbose: true,
});
