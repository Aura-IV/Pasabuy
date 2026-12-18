import "server-only";

import { db } from "@/db";
import { createAuth } from "@/lib/auth-config";

export async function verifyMailbox(token: string) {
  // Only ordinary, identity-bound mailbox links are accepted by this entry point.
  // Better Auth authenticates the complete token, including expiry.
  const payload: unknown = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
  if (
    !payload ||
    typeof payload !== "object" ||
    !("userId" in payload) ||
    typeof payload.userId !== "string" ||
    "updateTo" in payload ||
    "requestType" in payload
  ) {
    throw new Error("Invalid verification link.");
  }
  await db.transaction(async (tx) => {
    await createAuth(tx).api.verifyEmail({ query: { token } });
  });
}
