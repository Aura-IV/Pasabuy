import "server-only";

import type { EvidenceAccess } from "@/lib/private-files/contracts";

import { resourceAllows, type ResourceAccess } from "./policy";
import { isIssuedActor } from "./session";
import type { ActiveActor } from "./types";

type EvidenceScope = Pick<EvidenceAccess, "customerId" | "shopperId" | "writable"> &
  Pick<ResourceAccess, "grants">;

/** Map an authoritative account and evidence snapshot to PB-11's existing policy inputs. */
export function toPrivateFileAccess(
  userId: string,
  actor: ActiveActor,
  scope: EvidenceScope,
): EvidenceAccess | null {
  if (!isIssuedActor(actor) || actor.userId !== userId) return null;
  return {
    role: actor.role,
    accountStatus: actor.accountStatus,
    customerId: scope.customerId,
    shopperId: scope.shopperId,
    writable: scope.writable,
    disputeReviewAllowed: resourceAllows(actor, "evidence:review", scope),
  };
}
