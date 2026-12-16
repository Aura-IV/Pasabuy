import "server-only";

import { isIssuedActor } from "./session";
import type { ActiveActor, Role } from "./types";

type Scope = "ownerId" | "customerId" | "shopperId" | "grant";

const permissions = {
  "profile:manage": { roles: ["customer", "shopper"], scope: "ownerId" },
  "addresses:manage": { roles: ["customer"], scope: "ownerId" },
  "shopper-applications:submit": { roles: ["customer"], scope: "ownerId" },
  "orders:create": { roles: ["customer"], scope: "customerId" },
  "orders:view-own": { roles: ["customer"], scope: "customerId" },
  "payment-evidence:submit": { roles: ["customer"], scope: "customerId" },
  "products:manage": { roles: ["shopper"], scope: "shopperId" },
  "campaigns:manage": { roles: ["shopper"], scope: "shopperId" },
  "orders:view-assigned": { roles: ["shopper"], scope: "shopperId" },
  "receipt-evidence:submit": { roles: ["shopper"], scope: "shopperId" },
  "refund-evidence:submit": { roles: ["shopper"], scope: "shopperId" },
  "shopper-applications:review": { roles: ["admin"], scope: "grant" },
  "moderation:perform": { roles: ["admin"], scope: "grant" },
  "accounts:manage-status": { roles: ["admin"], scope: "grant" },
  "disputes:review": { roles: ["admin"], scope: "grant" },
  "evidence:review": { roles: ["admin"], scope: "grant" },
  "administration:access": { roles: ["admin"], scope: "grant" },
} as const satisfies Record<string, { roles: readonly Role[]; scope: Scope }>;

export type Permission = keyof typeof permissions;

export interface ResourceAccess {
  ownerId?: string;
  customerId?: string;
  shopperId?: string;
  /** Effective grants for this specific resource, resolved by the trusted data source. */
  grants?: readonly { userId: string; permission: Permission }[];
}

export function roleAllows(role: Role, permission: Permission): boolean {
  if (!Object.hasOwn(permissions, permission)) return false;
  return permissions[permission].roles.some((allowed) => allowed === role);
}

export function resourceAllows(
  actor: ActiveActor,
  permission: Permission,
  resource: ResourceAccess,
): boolean {
  if (!isIssuedActor(actor) || !roleAllows(actor.role, permission)) return false;
  const { scope } = permissions[permission];
  if (scope === "grant") {
    return (
      resource.grants?.some(
        (grant) => grant.userId === actor.userId && grant.permission === permission,
      ) === true
    );
  }
  return resource[scope] === actor.userId;
}

/** Called only with the user ID created by the trusted registration flow. */
export function newCustomerProfile(userId: string) {
  return { userId, role: "customer", status: "active" } as const;
}
