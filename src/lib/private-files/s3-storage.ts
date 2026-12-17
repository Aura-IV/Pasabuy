import "server-only";

import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

import {
  DOWNLOAD_TTL_SECONDS,
  EVIDENCE_OBJECT_KEY,
  PRIVATE_CACHE_CONTROL,
  PrivateFileError,
  type PrivateObjectStorage,
} from "./contracts";

interface Settings {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

interface Options {
  storageClass?: "STANDARD";
  isAdditionalConflict?: (failure: { name?: string }, status: number | undefined) => boolean;
}

export function createS3PrivateStorage(
  readSettings: () => Settings,
  options: Options = {},
): PrivateObjectStorage {
  let connection: { client: S3Client; bucket: string } | undefined;

  function object(key: string) {
    if (!EVIDENCE_OBJECT_KEY.test(key)) throw new PrivateFileError("invalid_target");
    if (!connection) {
      const { bucket, endpoint, region, accessKeyId, secretAccessKey } = readSettings();
      connection = {
        bucket,
        client: new S3Client({
          endpoint,
          region,
          forcePathStyle: true,
          credentials: { accessKeyId, secretAccessKey },
          requestChecksumCalculation: "WHEN_REQUIRED",
          responseChecksumValidation: "WHEN_REQUIRED",
          maxAttempts: 1,
        }),
      };
    }
    const { client, bucket } = connection;
    return { client, input: { Bucket: bucket, Key: key } };
  }

  return {
    async put(key, image, writeId) {
      const { client, input } = object(key);
      try {
        await client.send(
          new PutObjectCommand({
            ...input,
            Body: image.bytes,
            ContentLength: image.bytes.length,
            ContentType: image.mimeType,
            ContentDisposition: `attachment; filename="evidence.${image.extension}"`,
            CacheControl: PRIVATE_CACHE_CONTROL,
            IfNoneMatch: "*",
            Metadata: { "write-id": writeId },
            StorageClass: options.storageClass,
          }),
          { abortSignal: AbortSignal.timeout(10_000) },
        );
      } catch (error) {
        const failure = error as { name?: string; $metadata?: { httpStatusCode?: number } } | null;
        const status = failure?.$metadata?.httpStatusCode;
        if (status === 412 || (failure && options.isAdditionalConflict?.(failure, status))) {
          throw new PrivateFileError("object_conflict");
        }
        throw new PrivateFileError("unavailable");
      }
    },

    async signGet(key) {
      const { client, input } = object(key);
      try {
        return await getSignedUrl(client, new GetObjectCommand(input), {
          expiresIn: DOWNLOAD_TTL_SECONDS,
        });
      } catch {
        throw new PrivateFileError("unavailable");
      }
    },

    async delete(key) {
      const { client, input } = object(key);
      try {
        await client.send(new DeleteObjectCommand(input), {
          abortSignal: AbortSignal.timeout(10_000),
        });
      } catch {
        throw new PrivateFileError("unavailable");
      }
    },
  };
}
