import "server-only";

import { AuthorizationError } from "@/lib/authorization/errors";

export function isHostedPreview() {
  const target = process.env.VERCEL_ENV;
  return (process.env.VERCEL === "1" || Boolean(target)) && target !== "production";
}

export function requireAuthDeployment() {
  if (isHostedPreview()) throw new AuthorizationError("unavailable");
}
