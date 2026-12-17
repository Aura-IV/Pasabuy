import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { users } from "./schema";

const timestamps = () => ({
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const userProfiles = pgTable(
  "user_profiles",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "restrict" }),
    displayName: text("display_name"),
    phone: text("phone"),
    role: text("role").notNull().default("customer"),
    status: text("status").notNull().default("active"),
    ...timestamps(),
  },
  (t) => [
    check("profile_role", sql`${t.role} in ('customer', 'shopper', 'admin')`),
    check("profile_status", sql`${t.status} in ('active', 'suspended', 'closed')`),
    check("profile_display_name", sql`char_length(btrim(${t.displayName})) between 1 and 100`),
    check("profile_phone", sql`${t.phone} ~ '^[+]?[0-9]{7,15}$'`),
  ],
);

export const deliveryAddresses = pgTable(
  "delivery_addresses",
  {
    id: bigint("id", { mode: "bigint" }).primaryKey().generatedAlwaysAsIdentity(),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => userProfiles.userId, { onDelete: "restrict" }),
    label: text("label").notNull(),
    recipient: text("recipient").notNull(),
    phone: text("phone").notNull(),
    line1: text("line1").notNull(),
    line2: text("line2"),
    barangay: text("barangay"),
    city: text("city").notNull(),
    province: text("province").notNull(),
    postalCode: text("postal_code").notNull(),
    isDefault: boolean("is_default").notNull().default(false),
    ...timestamps(),
  },
  (t) => [
    index("delivery_addresses_owner_idx").on(t.ownerId),
    uniqueIndex("delivery_addresses_one_default_idx")
      .on(t.ownerId)
      .where(sql`${t.isDefault}`),
    check("address_postal_code", sql`${t.postalCode} ~ '^[0-9]{4}$'`),
    check("address_phone", sql`${t.phone} ~ '^[+]?[0-9]{7,15}$'`),
    check(
      "address_text_lengths",
      sql`
    char_length(btrim(${t.label})) between 1 and 60 and
    char_length(btrim(${t.recipient})) between 1 and 100 and
    char_length(btrim(${t.line1})) between 1 and 200 and
    ( ${t.line2} is null or char_length(btrim(${t.line2})) between 1 and 200 ) and
    ( ${t.barangay} is null or char_length(btrim(${t.barangay})) between 1 and 100 ) and
    char_length(btrim(${t.city})) between 1 and 100 and
    char_length(btrim(${t.province})) between 1 and 100
  `,
    ),
  ],
);
