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

export function createR2Storage(): PrivateObjectStorage {
  let connection: { client: S3Client; bucket: string } | undefined;
  function connect() {
    if (connection) return connection;
    const {
      R2_ACCOUNT_ID: account,
      R2_ACCESS_KEY_ID: accessKeyId,
      R2_SECRET_ACCESS_KEY: secretAccessKey,
      R2_BUCKET_NAME: bucket,
    } = process.env;
    if (
      !account ||
      !/^[a-f0-9]{32}$/i.test(account) ||
      !accessKeyId ||
      !secretAccessKey ||
      !bucket ||
      !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket)
    ) {
      throw new PrivateFileError("storage_unconfigured");
    }
    connection = {
      bucket,
      client: new S3Client({
        endpoint: `https://${account}.r2.cloudflarestorage.com`,
        region: "auto",
        forcePathStyle: true,
        credentials: { accessKeyId, secretAccessKey },
        requestChecksumCalculation: "WHEN_REQUIRED",
        responseChecksumValidation: "WHEN_REQUIRED",
        maxAttempts: 1,
      }),
    };
    return connection;
  }

  function object(key: string) {
    if (!EVIDENCE_OBJECT_KEY.test(key)) throw new PrivateFileError("invalid_target");
    const { client, bucket } = connect();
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
            StorageClass: "STANDARD",
          }),
          { abortSignal: AbortSignal.timeout(10_000) },
        );
      } catch (error) {
        const failure = error as { name?: string; $metadata?: { httpStatusCode?: number } } | null;
        const status = failure?.$metadata?.httpStatusCode;
        if (status === 412 || (status === 409 && failure?.name === "ObjectLockedByBucketPolicy")) {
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
