import "server-only";

import { PrivateFileError } from "./contracts";
import { createS3PrivateStorage } from "./s3-storage";

const NEON_STORAGE_ORIGIN =
  /^https:\/\/br-[a-z0-9-]+\.storage\.(?:[a-z0-9-]+\.)+aws\.neon\.tech\/?(?![\s\S])/;
const AWS_REGION = /^[a-z]{2}(?:-[a-z0-9]+)+-\d+(?![\s\S])/;
const BUCKET = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9](?![\s\S])/;

export function createPrivateObjectStorage() {
  return createS3PrivateStorage(() => {
    const {
      AWS_ENDPOINT_URL_S3: endpoint,
      AWS_REGION: region,
      AWS_ACCESS_KEY_ID: accessKeyId,
      AWS_SECRET_ACCESS_KEY: secretAccessKey,
      NEON_STORAGE_BUCKET: bucket,
    } = process.env;

    if (
      !endpoint ||
      !NEON_STORAGE_ORIGIN.test(endpoint) ||
      !region ||
      !AWS_REGION.test(region) ||
      !accessKeyId ||
      /\s/.test(accessKeyId) ||
      !secretAccessKey ||
      /\s/.test(secretAccessKey) ||
      !bucket ||
      !BUCKET.test(bucket)
    ) {
      throw new PrivateFileError("storage_unconfigured");
    }
    return { endpoint, region, accessKeyId, secretAccessKey, bucket };
  });
}
