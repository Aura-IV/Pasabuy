import { headers } from "next/headers";

import { auth } from "@/lib/auth";
import { isHostedPreview } from "@/lib/auth-deployment";

export async function getSession() {
  if (isHostedPreview()) return null;
  const session = await auth.api.getSession({
    headers: await headers(),
    query: { disableCookieCache: true },
  });
  return session?.user.emailVerified ? session : null;
}
