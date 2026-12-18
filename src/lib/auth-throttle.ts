import "server-only";

import { createHmac } from "node:crypto";
import { and, eq, like, lt, sql } from "drizzle-orm";

import { db } from "@/db";
import { verifications } from "@/db/schema";

const WINDOW_MS = 15 * 60 * 1000;
const PREFIX = "pb06-rate:";
const quotas = { register: 5, login: 10, resend: 3, verify: 20 } as const;

export async function allowAuthRequest(operation: keyof typeof quotas, email?: string) {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("Authentication is unavailable.");

  const now = Date.now();
  const window = Math.floor(now / WINDOW_MS);
  const expiresAt = new Date((window + 1) * WINDOW_MS);
  const keys = [{ id: `${PREFIX}${operation}:global:${window}`, maximum: 250 }];
  if (email) {
    const digest = createHmac("sha256", secret).update(email.trim().toLowerCase()).digest("hex");
    keys.push({ id: `${PREFIX}${operation}:${digest}:${window}`, maximum: quotas[operation] });
  }

  return db.transaction(async (tx) => {
    // Lock in the same order on every instance. Never hold locks while sending mail.
    const remaining: { id: string; rowId?: string; count: number }[] = [];
    for (const { id, maximum } of keys) {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${id}, 0))`);
      const [row] = await tx
        .select({ id: verifications.id, value: verifications.value })
        .from(verifications)
        .where(eq(verifications.identifier, id))
        .limit(1);
      const count = row ? Number(row.value) : 0;
      if (!Number.isSafeInteger(count) || count < 0 || count >= maximum) return false;
      remaining.push({ id, rowId: row?.id, count: count + 1 });
    }
    for (const { id, rowId, count } of remaining) {
      if (rowId) {
        await tx
          .update(verifications)
          .set({ value: String(count), updatedAt: new Date(now) })
          .where(eq(verifications.id, rowId));
      } else {
        await tx.insert(verifications).values({ identifier: id, value: String(count), expiresAt });
      }
    }

    if (remaining[0].count === 1) {
      await tx
        .delete(verifications)
        .where(
          and(
            like(verifications.identifier, PREFIX + "%"),
            lt(verifications.expiresAt, new Date(now - WINDOW_MS)),
          ),
        );
    }
    return true;
  });
}
