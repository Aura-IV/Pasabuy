import "server-only";

import { AuthorizationError } from "./errors";
import {
  ROLES,
  type ActiveActor,
  type AuthorizationRepository,
  type ReadVerifiedSession,
} from "./types";

const issuedActors = new WeakSet<ActiveActor>();

export function isIssuedActor(actor: ActiveActor): boolean {
  return issuedActors.has(actor);
}

export async function readAuthorization<T>(lookup: () => Promise<T>): Promise<T> {
  try {
    return await lookup();
  } catch {
    throw new AuthorizationError("unavailable");
  }
}

export function createSessionChecks(
  readVerifiedSession: ReadVerifiedSession,
  repository: AuthorizationRepository,
) {
  async function getAuthenticatedIdentity() {
    const session = await readAuthorization(readVerifiedSession);
    if (
      typeof session?.userId !== "string" ||
      !session.userId.trim() ||
      !(session.expiresAt instanceof Date) ||
      !(session.expiresAt.getTime() > Date.now())
    ) {
      return null;
    }
    return { userId: session.userId };
  }

  async function requireAuthentication() {
    const identity = await getAuthenticatedIdentity();
    if (!identity) throw new AuthorizationError("unauthenticated");
    return identity;
  }

  async function requireActiveAccount(): Promise<ActiveActor> {
    const { userId } = await requireAuthentication();
    const profile = await readAuthorization(() => repository.findProfile(userId));
    const role = ROLES.find((value) => value === profile?.role);
    if (
      !profile ||
      profile.userId !== userId ||
      profile.status !== "active" ||
      !role ||
      (role === "shopper" && profile.shopperApproved !== true)
    ) {
      throw new AuthorizationError("forbidden");
    }

    // Bind the checked state to this object identity. Parsed or copied objects cannot inherit it.
    const actor = Object.freeze({ userId, role, accountStatus: profile.status }) as ActiveActor;
    issuedActors.add(actor);
    return actor;
  }

  return { getAuthenticatedIdentity, requireAuthentication, requireActiveAccount };
}
