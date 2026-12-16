import "server-only";

import { randomUUID } from "node:crypto";

import {
  DOWNLOAD_TTL_SECONDS,
  EVIDENCE_OBJECT_KEY,
  PRIVATE_CACHE_CONTROL,
  PrivateFileError,
  type EvidenceTarget,
  type OrphanReason,
  type PrivateFileDependencies,
  type UploadBody,
} from "./contracts";
import { validateEvidenceImage } from "./image";
import { canDownload, canUpload, evidenceKind, toAssociation } from "./policy";

export function createPrivateFileService(deps: PrivateFileDependencies) {
  const { repository, storage } = deps;

  async function read<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch {
      throw new PrivateFileError("unavailable");
    }
  }

  async function trustedUser() {
    const session = await read(deps.session);
    if (!session?.userId) throw new PrivateFileError("unauthenticated");
    return session.userId;
  }

  async function recordCandidate(key: string, writeId: string, reason: OrphanReason) {
    await read(() => deps.recordOrphanCandidate({ key, writeId, reason }));
  }

  return {
    async upload(target: EvidenceTarget, body: UploadBody) {
      const userId = await trustedUser();
      const association = toAssociation(target);
      const { kind, id } = target;
      const access = await read(() => repository.getUploadAccess(userId, { kind, id }));
      if (!access || !canUpload(userId, kind, access)) throw new PrivateFileError("not_found");

      const image = await validateEvidenceImage(body);
      const key = `evidence/${randomUUID()}`;
      const writeId = randomUUID();
      try {
        await storage.put(key, image, writeId);
      } catch (error) {
        if (
          error instanceof PrivateFileError &&
          (error.code === "object_conflict" || error.code === "storage_unconfigured")
        ) {
          throw error;
        }
        await recordCandidate(key, writeId, "upload_uncertain");
        throw new PrivateFileError("unavailable");
      }

      let fileId: bigint | null;
      try {
        fileId = await repository.attach(
          {
            ...association,
            uploadedBy: userId,
            objectKey: key,
            mimeType: image.mimeType,
            byteCount: image.bytes.length,
          },
          (freshAccess) => canUpload(userId, kind, freshAccess),
        );
      } catch {
        // The transaction might have committed. Reconcile by unique key before removing the object.
        await recordCandidate(key, writeId, "attachment_uncertain");
        throw new PrivateFileError("unavailable");
      }

      if (fileId === null) {
        try {
          await storage.delete(key);
        } catch {
          await recordCandidate(key, writeId, "cleanup_failed");
          throw new PrivateFileError("unavailable");
        }
        throw new PrivateFileError("not_found");
      }

      return { id: fileId, mimeType: image.mimeType, byteCount: image.bytes.length };
    },

    async download(fileId: bigint) {
      const userId = await trustedUser();
      if (typeof fileId !== "bigint" || fileId <= BigInt(0))
        throw new PrivateFileError("invalid_target");
      const result = await read(() => repository.getDownloadAccess(userId, fileId));
      const key = result?.file.objectKey;
      if (
        !result ||
        result.file.id !== fileId ||
        result.file.purgedAt !== null ||
        !key ||
        !EVIDENCE_OBJECT_KEY.test(key) ||
        !evidenceKind(result.file) ||
        !canDownload(userId, result.access)
      ) {
        throw new PrivateFileError("not_found");
      }

      const url = await read(() => storage.signGet(key));
      return {
        url,
        expiresInSeconds: DOWNLOAD_TTL_SECONDS,
        cacheControl: PRIVATE_CACHE_CONTROL,
      };
    },
  };
}
