import { DeleteObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createR2Storage } from "@/lib/private-files/r2";

vi.mock("server-only", () => ({}));

const key = "evidence/aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa";
const writeId = "bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb";
const image = { bytes: Buffer.from("synthetic"), mimeType: "image/png", extension: "png" } as const;

beforeEach(() => {
  vi.stubEnv("R2_ACCOUNT_ID", "a".repeat(32));
  vi.stubEnv("R2_ACCESS_KEY_ID", "synthetic-key");
  vi.stubEnv("R2_SECRET_ACCESS_KEY", "synthetic-secret");
  vi.stubEnv("R2_BUCKET_NAME", "test-private-evidence");
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("R2 private object adapter", () => {
  it("constructs without credentials and fails safely when first used", async () => {
    vi.stubEnv("R2_ACCOUNT_ID", undefined);
    const adapter = createR2Storage();
    const send = vi.spyOn(S3Client.prototype, "send").mockResolvedValue(undefined);
    await expect(adapter.put(key, image, writeId)).rejects.toMatchObject({
      code: "storage_unconfigured",
    });
    expect(send).not.toHaveBeenCalled();
  });

  it("rejects arbitrary object keys before signing", async () => {
    await expect(createR2Storage().signGet("../anything")).rejects.toMatchObject({ status: 400 });
  });

  it("uses a conditional private write with fixed safe download headers", async () => {
    const send = vi.spyOn(S3Client.prototype, "send").mockResolvedValue(undefined);
    await expect(createR2Storage().put(key, image, writeId)).resolves.toBeUndefined();
    const command = send.mock.calls[0][0] as PutObjectCommand;
    expect(command).toBeInstanceOf(PutObjectCommand);
    expect(command.input).toMatchObject({
      Bucket: "test-private-evidence",
      Key: key,
      ContentLength: image.bytes.length,
      ContentType: "image/png",
      ContentDisposition: 'attachment; filename="evidence.png"',
      CacheControl: "private, no-store",
      IfNoneMatch: "*",
      Metadata: { "write-id": writeId },
      StorageClass: "STANDARD",
    });
    expect(command.input.ACL).toBeUndefined();
  });

  it("generates an S3 endpoint URL with a real 60-second signature without network access", async () => {
    const send = vi.spyOn(S3Client.prototype, "send").mockResolvedValue(undefined);
    const url = new URL(await createR2Storage().signGet(key));
    expect(url.origin).toBe(`https://${"a".repeat(32)}.r2.cloudflarestorage.com`);
    expect(url.pathname).toBe(`/test-private-evidence/${key}`);
    expect(url.searchParams.get("X-Amz-Expires")).toBe("60");
    expect(url.searchParams.get("X-Amz-Signature")).toMatch(/^[a-f0-9]{64}$/);
    expect(send).not.toHaveBeenCalled();
  });

  it("translates conflicts and provider errors without leaking provider details", async () => {
    const send = vi
      .spyOn(S3Client.prototype, "send")
      .mockRejectedValueOnce({
        $metadata: { httpStatusCode: 412 },
        message: "synthetic private details",
      })
      .mockRejectedValueOnce(new Error("synthetic private details"));
    const adapter = createR2Storage();
    await expect(adapter.put(key, image, writeId)).rejects.toThrow(/^object_conflict$/);
    await expect(adapter.put(key, image, writeId)).rejects.toThrow(/^unavailable$/);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("recognizes a bucket retention lock as a conflict without logging provider data", async () => {
    vi.spyOn(S3Client.prototype, "send").mockRejectedValueOnce({
      name: "ObjectLockedByBucketPolicy",
      $metadata: { httpStatusCode: 409 },
    });
    await expect(createR2Storage().put(key, image, writeId)).rejects.toThrow(/^object_conflict$/);
  });

  it("deletes a key via the private bucket for internal compensation", async () => {
    const send = vi.spyOn(S3Client.prototype, "send").mockResolvedValue(undefined);
    await expect(createR2Storage().delete(key)).resolves.toBeUndefined();
    expect(send.mock.calls[0][0]).toBeInstanceOf(DeleteObjectCommand);
    expect((send.mock.calls[0][0] as DeleteObjectCommand).input).toEqual({
      Bucket: "test-private-evidence",
      Key: key,
    });
  });
});
