import "server-only";

import { AuthorizationError } from "./errors";
import { resourceAllows, roleAllows, type Permission, type ResourceAccess } from "./policy";
import { createSessionChecks, readAuthorization } from "./session";
import type { ActiveActor, AuthorizationRepository, ReadVerifiedSession, Role } from "./types";

export function createAuthorization(
  readVerifiedSession: ReadVerifiedSession,
  repository: AuthorizationRepository,
) {
  const session = createSessionChecks(readVerifiedSession, repository);
  const { requireActiveAccount } = session;

  async function requireRole(...roles: readonly Role[]) {
    const actor = await requireActiveAccount();
    if (!roles.includes(actor.role)) throw new AuthorizationError("forbidden");
    return actor;
  }

  /** A trusted resolver must query the exact requested resource and its current access scope. */
  async function requirePermission<T extends ResourceAccess>(
    permission: Permission,
    lookup: (actor: ActiveActor) => Promise<T | null>,
  ) {
    const actor = await requireActiveAccount();
    if (!roleAllows(actor.role, permission)) throw new AuthorizationError("forbidden");
    const resource = await readAuthorization(() => lookup(actor));
    if (!resource || !resourceAllows(actor, permission, resource)) {
      throw new AuthorizationError("not_found");
    }
    return { actor, resource };
  }

  return {
    ...session,
    requireRole,
    requirePermission,
  };
}
