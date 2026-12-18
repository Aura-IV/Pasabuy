import { and, eq, inArray } from "drizzle-orm";

import type { db } from "@/db";
import { sessions, users } from "@/db/schema";

type AuthDatabase = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Call only for one approved identity during a transition or while holding its verification lock. */
export function revokeUnverifiedSessions(database: AuthDatabase, userId: string) {
  const eligible = database
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.emailVerified, false), eq(users.id, userId)));
  return database.delete(sessions).where(inArray(sessions.userId, eligible));
}
