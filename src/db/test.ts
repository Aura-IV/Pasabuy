import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import * as schema from "./schema";

const connectionString = process.env.TEST_DATABASE_URL;

if (!connectionString) {
  throw new Error("TEST_DATABASE_URL is not configured.");
}

export const testPool = new Pool({
  connectionString,
  max: 2,
});

export const testDb = drizzle(testPool, { schema });
