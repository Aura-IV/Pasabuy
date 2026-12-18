import "server-only";

import { after } from "next/server";

import { db } from "@/db";
import { createAuth } from "@/lib/auth-config";
import { localEmailTransport } from "@/lib/email/transport";

/** Keep address existence and mail provider latency out of the public response. */
export const mailAuth = createAuth(db, async (message) => {
  after(async () => {
    try {
      await localEmailTransport(message);
    } catch {
      console.warn("[auth] Verification mail delivery unavailable.");
    }
  });
});
