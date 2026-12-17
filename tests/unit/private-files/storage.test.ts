import { DeleteObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createPrivateObjectStorage } from "@/lib/private-files/storage";

vi.mock("server-only", () => ({}));

const key = "evidence/aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa";
const writeId = "bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb";
const image = { bytes: Buffer.from("synthetic"), mimeType: "image/png", extension: "png" } as const;
const endpoint = "https://br-fixture-123.storage.c-2.ap-southeast-1.aws.neon.tech";
const settings = {
  AWS_ENDPOINT_URL_S3: endpoint,
  AWS_REGION: "ap-southeast-1",
  AWS_ACCESS_KEY_ID: "synthetic-key",
  AWS_SECRET_ACCESS_KEY: "synthetic-secret",
  NEON_STORAGE_BUCKET: "uploads-fixture",
};

beforeEach(() => {
  for (const [name, value] of Object.entries(settings)) vi.stubEnv(name, value);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("Neon private object adapter", () => {
  it.each(Object.keys(settings))("requires %s only on first storage access", async (name) => {
    vi.stubEnv(name, undefined);
    const adapter = createPrivateObjectStorage();
    const send = vi.spyOn(S3Client.prototype, "send");
    await expect(adapter.signGet(key)).rejects.toThrow(/^storage_unconfigured$/);
    expect(send).not.toHaveBeenCalled();
  });

  it.each([
    endpoint.replace("https:", "http:"),
    endpoint + ".example.com",
    endpoint + "/other-bucket",
    endpoint + "?secret=fixture",
    endpoint.replace("https://", "https://user@"),
    endpoint.replace("br-fixture-123", "other-host"),
    endpoint + "\n",
  ])("rejects an untrusted endpoint %j", async (value) => {
    vi.stubEnv("AWS_ENDPOINT_URL_S3", value);
    await expect(createPrivateObjectStorage().put(key, image, writeId)).rejects.toThrow(
      /^storage_unconfigured$/,
    );
  });

  it("rejects invalid keys before configuration or provider access", async () => {
    vi.stubEnv("AWS_ENDPOINT_URL_S3", undefined);
    const adapter = createPrivateObjectStorage();
    const send = vi.spyOn(S3Client.prototype, "send");
    await expect(adapter.put("../anything", image, writeId)).rejects.toThrow(/^invalid_target$/);
    await expect(adapter.signGet(key + "\n")).rejects.toThrow(/^invalid_target$/);
    await expect(adapter.delete("/absolute")).rejects.toThrow(/^invalid_target$/);
    expect(send).not.toHaveBeenCalled();
  });

  it("uses the private bucket and a conditional write with safe download metadata", async () => {
    const send = vi.spyOn(S3Client.prototype, "send").mockResolvedValue(undefined);
    await expect(createPrivateObjectStorage().put(key, image, writeId)).resolves.toBeUndefined();
    const command = send.mock.calls[0][0] as PutObjectCommand;
    expect(command).toBeInstanceOf(PutObjectCommand);
    expect(command.input).toMatchObject({
      Bucket: "uploads-fixture",
      Key: key,
      Body: image.bytes,
      ContentLength: image.bytes.length,
      ContentType: "image/png",
      ContentDisposition: 'attachment; filename="evidence.png"',
      CacheControl: "private, no-store",
      IfNoneMatch: "*",
      Metadata: { "write-id": writeId },
    });
    expect(command.input.ACL).toBeUndefined();
    expect(command.input.StorageClass).toBeUndefined();
  });

  it("signs a path-style GET for 60 seconds without making a network request", async () => {
    const send = vi.spyOn(S3Client.prototype, "send");
    const url = new URL(await createPrivateObjectStorage().signGet(key));
    expect(url.origin).toBe(endpoint);
    expect(url.pathname).toBe(`/uploads-fixture/${key}`);
    expect(url.searchParams.get("X-Amz-Expires")).toBe("60");
    expect(url.searchParams.get("X-Amz-Signature")).toMatch(/^[a-f0-9]{64}$/);
    expect(send).not.toHaveBeenCalled();
  });

  it("maps conditional conflicts and invalid provider credentials without leaking details", async () => {
    vi.spyOn(S3Client.prototype, "send")
      .mockRejectedValueOnce({ $metadata: { httpStatusCode: 412 }, message: "private fixture" })
      .mockRejectedValueOnce({ $metadata: { httpStatusCode: 403 }, message: "private fixture" })
      .mockRejectedValueOnce(new Error("private fixture"));
    const adapter = createPrivateObjectStorage();
    await expect(adapter.put(key, image, writeId)).rejects.toThrow(/^object_conflict$/);
    await expect(adapter.put(key, image, writeId)).rejects.toThrow(/^unavailable$/);
    await expect(adapter.delete(key)).rejects.toThrow(/^unavailable$/);
  });

  it("preserves internal compensation via a scoped delete", async () => {
    const send = vi.spyOn(S3Client.prototype, "send").mockResolvedValue(undefined);
    await expect(createPrivateObjectStorage().delete(key)).resolves.toBeUndefined();
    const command = send.mock.calls[0][0] as DeleteObjectCommand;
    expect(command).toBeInstanceOf(DeleteObjectCommand);
    expect(command.input).toEqual({ Bucket: "uploads-fixture", Key: key });
  });
});
