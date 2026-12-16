import "server-only";

import type {
  EvidenceAccess,
  EvidenceAssociation,
  EvidenceKind,
  EvidenceTarget,
} from "./contracts";
import { PrivateFileError } from "./contracts";

export function toAssociation(target: EvidenceTarget): EvidenceAssociation {
  if (typeof target.id !== "bigint" || target.id <= BigInt(0)) {
    throw new PrivateFileError("invalid_target");
  }

  switch (target.kind) {
    case "payment":
      return { paymentId: target.id, receiptId: null, refundId: null };
    case "receipt":
      return { paymentId: null, receiptId: target.id, refundId: null };
    case "refund":
      return { paymentId: null, receiptId: null, refundId: target.id };
    default:
      throw new PrivateFileError("invalid_target");
  }
}

export function evidenceKind(association: EvidenceAssociation): EvidenceKind | null {
  const associations = [
    ["payment", association.paymentId],
    ["receipt", association.receiptId],
    ["refund", association.refundId],
  ] as const;
  const matches = associations.filter(([, id]) => id !== null);

  if (matches.length !== 1) return null;
  const [kind, id] = matches[0];
  return typeof id === "bigint" && id > BigInt(0) ? kind : null;
}

export function canUpload(userId: string, kind: EvidenceKind, access: EvidenceAccess): boolean {
  if (access.accountStatus !== "active" || !access.writable) return false;

  return kind === "payment"
    ? access.role === "customer" && access.customerId === userId
    : access.role === "shopper" && access.shopperId === userId;
}

export function canDownload(userId: string, access: EvidenceAccess): boolean {
  if (access.accountStatus !== "active") return false;

  switch (access.role) {
    case "customer":
      return access.customerId === userId;
    case "shopper":
      return access.shopperId === userId;
    case "admin":
      return access.disputeReviewAllowed === true;
    default:
      return false;
  }
}
