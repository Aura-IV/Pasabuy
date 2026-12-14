import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

// Placeholder table so the migration workflow has something to generate.
// Replace it with the real Pasabuy schema (users, products, orders, ...).
export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  name: text("name"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
