export type EvidenceKind = "payment" | "receipt" | "refund";

export interface EvidenceTarget {
  kind: EvidenceKind;
  id: bigint;
}

export type EvidenceAssociation =
  | { paymentId: bigint; receiptId: null; refundId: null }
  | { paymentId: null; receiptId: bigint; refundId: null }
  | { paymentId: null; receiptId: null; refundId: bigint };

export type ImageMime = "image/jpeg" | "image/png" | "image/webp";

export interface EvidenceImage {
  bytes: Buffer;
  mimeType: ImageMime;
  extension: "jpg" | "png" | "webp";
}

export interface UploadBody {
  filename: string;
  mimeType: string;
  stream: ReadableStream<Uint8Array>;
}

export interface EvidenceAccess {
  role: "customer" | "shopper" | "admin";
  accountStatus: "active" | "suspended" | "closed";
  customerId: string;
  shopperId: string;
  writable: boolean;
  disputeReviewAllowed: boolean;
}

export type NewPrivateFile = EvidenceAssociation & {
  uploadedBy: string;
  objectKey: string;
  mimeType: ImageMime;
  byteCount: number;
};

export type PrivateFile = EvidenceAssociation &
  Omit<NewPrivateFile, "objectKey"> & {
    id: bigint;
    objectKey: string | null;
    purgedAt: Date | null;
    createdAt: Date;
  };

export interface EvidenceRepository {
  getUploadAccess(userId: string, target: EvidenceTarget): Promise<EvidenceAccess | null>;
  getDownloadAccess(
    userId: string,
    fileId: bigint,
  ): Promise<{ file: PrivateFile; access: EvidenceAccess } | null>;
  /**
   * Resolve fresh access from the candidate's parent, lock the authorization/state rows,
   * and call authorize inside the same transaction as the insert.
   * Null guarantees no insert committed. Throw if the outcome is unknown.
   */
  attach(
    candidate: NewPrivateFile,
    authorize: (freshAccess: EvidenceAccess) => boolean,
  ): Promise<bigint | null>;
}

export interface PrivateObjectStorage {
  put(key: string, image: EvidenceImage, writeId: string): Promise<void>;
  signGet(key: string): Promise<string>;
  delete(key: string): Promise<void>;
}

export type OrphanReason = "upload_uncertain" | "attachment_uncertain" | "cleanup_failed";

export const DOWNLOAD_TTL_SECONDS = 60;
export const PRIVATE_CACHE_CONTROL = "private, no-store";
export const EVIDENCE_OBJECT_KEY =
  /^evidence\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}(?![\s\S])/;

export interface PrivateFileDependencies {
  session(): Promise<{ userId: string } | null>;
  repository: EvidenceRepository;
  storage: PrivateObjectStorage;
  recordOrphanCandidate(candidate: {
    key: string;
    writeId: string;
    reason: OrphanReason;
  }): Promise<void>;
}

const statuses = {
  unauthenticated: 401,
  invalid_file: 400,
  invalid_target: 400,
  not_found: 404,
  object_conflict: 409,
  upload_timeout: 408,
  too_large: 413,
  storage_unconfigured: 503,
  unavailable: 503,
} as const;

export class PrivateFileError extends Error {
  readonly status: (typeof statuses)[keyof typeof statuses];

  constructor(readonly code: keyof typeof statuses) {
    super(code);
    this.name = "PrivateFileError";
    this.status = statuses[code];
  }
}
