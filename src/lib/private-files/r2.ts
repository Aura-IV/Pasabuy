import "server-only";

import { PrivateFileError } from "./contracts";
import { createS3PrivateStorage } from "./s3-storage";

export function createR2Storage() {
  return createS3PrivateStorage(
    () => {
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
      return {
        endpoint: `https://${account}.r2.cloudflarestorage.com`,
        region: "auto",
        bucket,
        accessKeyId,
        secretAccessKey,
      };
    },
    {
      storageClass: "STANDARD",
      isAdditionalConflict: (failure, status) =>
        status === 409 && failure.name === "ObjectLockedByBucketPolicy",
    },
  );
}
