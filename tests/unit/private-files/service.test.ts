import sharp from "sharp";
import { beforeAll, describe, expect, it, vi } from "vitest";

import {
  EVIDENCE_OBJECT_KEY,
  PrivateFileError,
  type EvidenceAccess,
  type EvidenceRepository,
  type PrivateFile,
} from "@/lib/private-files/contracts";
import { createPrivateFileService } from "@/lib/private-files/service";

vi.mock("server-only", () => ({}));

const key = "evidence/aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa";
const shopper = "shopper-1";
const customer = "customer-1";
const access: EvidenceAccess = {
  role: "customer",
  accountStatus: "active",
  customerId: customer,
  shopperId: shopper,
  writable: true,
  disputeReviewAllowed: false,
};

const file: PrivateFile = {
  id: BigInt(1),
  paymentId: BigInt(2),
  receiptId: null,
  refundId: null,
  uploadedBy: customer,
  objectKey: key,
  mimeType: "image/png",
  byteCount: 99,
  purgedAt: null,
  createdAt: new Date(0),
};

let png: Buffer;
beforeAll(async () => {
  png = await sharp({
    create: { width: 2, height: 2, channels: 3, background: "white" },
  })
    .png()
    .toBuffer();
});

function image() {
  return {
    filename: "proof.png",
    mimeType: "image/png",
    stream: new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(png);
        controller.close();
      },
    }),
  };
}

function fixture() {
  const session = vi
    .fn<() => Promise<{ userId: string } | null>>()
    .mockResolvedValue({ userId: customer });
  const repository = {
    getUploadAccess: vi.fn<EvidenceRepository["getUploadAccess"]>().mockResolvedValue(access),
    getDownloadAccess: vi
      .fn<EvidenceRepository["getDownloadAccess"]>()
      .mockResolvedValue({ file, access }),
    attach: vi.fn<EvidenceRepository["attach"]>(async (_candidate, authorize) =>
      authorize(access) ? BigInt(1) : null,
    ),
  };
  const storage = {
    put: vi.fn().mockResolvedValue(undefined),
    signGet: vi.fn().mockResolvedValue("https://example.invalid/synthetic-signed-url"),
    delete: vi.fn().mockResolvedValue(undefined),
  };
  const recordOrphanCandidate = vi.fn().mockResolvedValue(undefined);

  return {
    service: createPrivateFileService({ session, repository, storage, recordOrphanCandidate }),
    session,
    repository,
    storage,
    recordOrphanCandidate,
  };
}

const target = { kind: "payment", id: BigInt(2) } as const;

describe("private evidence service", () => {
  it("rejects unauthenticated requests before looking up metadata or calling storage", async () => {
    const f = fixture();
    f.session.mockResolvedValue(null);
    await expect(f.service.upload(target, image())).rejects.toMatchObject({ status: 401 });
    await expect(f.service.download(BigInt(1))).rejects.toMatchObject({ status: 401 });
    expect(f.repository.getUploadAccess).not.toHaveBeenCalled();
    expect(f.repository.getDownloadAccess).not.toHaveBeenCalled();
    expect(f.storage.put).not.toHaveBeenCalled();
    expect(f.storage.signGet).not.toHaveBeenCalled();
  });

  it("uploads validated private bytes and returns metadata without the key or URL", async () => {
    const f = fixture();
    const result = await f.service.upload(target, image());
    const [objectKey, normalized] = f.storage.put.mock.calls[0];
    expect(objectKey).toMatch(EVIDENCE_OBJECT_KEY);
    const [candidate] = f.repository.attach.mock.calls[0];
    expect(candidate).toEqual({
      uploadedBy: customer,
      paymentId: BigInt(2),
      receiptId: null,
      refundId: null,
      objectKey,
      mimeType: "image/png",
      byteCount: normalized.bytes.length,
    });
    expect(result).toEqual({
      id: BigInt(1),
      mimeType: candidate.mimeType,
      byteCount: candidate.byteCount,
    });
  });

  it("gives concurrent uploads separate object keys and write markers", async () => {
    const f = fixture();
    await Promise.all([f.service.upload(target, image()), f.service.upload(target, image())]);
    const keys = f.storage.put.mock.calls.map(([objectKey]) => objectKey);
    const writeIds = f.storage.put.mock.calls.map(([, , writeId]) => writeId);
    expect(new Set(keys).size).toBe(2);
    expect(new Set(writeIds).size).toBe(2);
    expect(keys.every((objectKey) => EVIDENCE_OBJECT_KEY.test(objectKey))).toBe(true);
  });

  it.each(["receipt", "refund"] as const)(
    "allows the assigned shopper to upload %s evidence",
    async (kind) => {
      const f = fixture();
      const shopperAccess = { ...access, role: "shopper" as const };
      f.session.mockResolvedValue({ userId: shopper });
      f.repository.getUploadAccess.mockResolvedValue(shopperAccess);
      f.repository.attach.mockImplementation(async (_candidate, authorize) =>
        authorize(shopperAccess) ? BigInt(1) : null,
      );
      await expect(f.service.upload({ kind, id: BigInt(3) }, image())).resolves.toMatchObject({
        id: BigInt(1),
      });
      expect(
        f.repository.attach.mock.calls[0][0][kind === "receipt" ? "receiptId" : "refundId"],
      ).toBe(BigInt(3));
    },
  );

  it("makes missing and inaccessible uploads indistinguishable", async () => {
    const f = fixture();
    f.session.mockResolvedValue({ userId: "other" });
    await expect(f.service.upload(target, image())).rejects.toMatchObject({ status: 404 });
    f.repository.getUploadAccess.mockResolvedValue(null);
    await expect(f.service.upload(target, image())).rejects.toMatchObject({ status: 404 });
    expect(f.storage.put).not.toHaveBeenCalled();
  });

  it("rejects invalid associations and invalid data before writing storage", async () => {
    const f = fixture();
    await expect(
      f.service.upload({ kind: "refund", id: BigInt(0) }, image()),
    ).rejects.toMatchObject({
      status: 400,
    });
    await expect(f.service.upload(target, { ...image(), filename: "x.svg" })).rejects.toMatchObject(
      { status: 400 },
    );
    expect(f.storage.put).not.toHaveBeenCalled();
  });

  it.each([
    [customer, access],
    [shopper, { ...access, role: "shopper" }],
    ["admin-1", { ...access, role: "admin", disputeReviewAllowed: true }],
  ] as const)("allows current authorized evidence access for %s", async (userId, freshAccess) => {
    const f = fixture();
    f.session.mockResolvedValue({ userId });
    f.repository.getDownloadAccess.mockResolvedValue({ file, access: freshAccess });
    await expect(f.service.download(BigInt(1))).resolves.toEqual({
      url: "https://example.invalid/synthetic-signed-url",
      expiresInSeconds: 60,
      cacheControl: "private, no-store",
    });
    expect(f.storage.signGet).toHaveBeenCalledExactlyOnceWith(key);
  });

  it.each([
    ["another customer", "customer-2", access],
    ["unrelated shopper", "shopper-2", { ...access, role: "shopper" }],
    ["suspended owner", customer, { ...access, accountStatus: "suspended" }],
    ["unauthorized admin", "admin-1", { ...access, role: "admin" }],
  ] as const)("denies %s without calling storage", async (_case, userId, freshAccess) => {
    const f = fixture();
    f.session.mockResolvedValue({ userId });
    f.repository.getDownloadAccess.mockResolvedValue({ file, access: freshAccess });
    await expect(f.service.download(BigInt(1))).rejects.toMatchObject({ status: 404 });
    expect(f.storage.signGet).not.toHaveBeenCalled();
  });

  it.each([
    { ...file, objectKey: null, purgedAt: new Date(0) },
    { ...file, purgedAt: new Date(0) },
    { ...file, receiptId: BigInt(3) },
    { ...file, objectKey: "../some-other-key" },
  ])("fails closed for an invalid or purged stored file", async (invalid) => {
    const f = fixture();
    f.repository.getDownloadAccess.mockResolvedValue({ file: invalid as PrivateFile, access });
    await expect(f.service.download(BigInt(1))).rejects.toMatchObject({ status: 404 });
    expect(f.storage.signGet).not.toHaveBeenCalled();
  });

  it("compensates after the repository confirms no insert and rechecks current access", async () => {
    const f = fixture();
    f.repository.attach.mockImplementation(async (_candidate, authorize) =>
      authorize({ ...access, accountStatus: "suspended" }) ? BigInt(1) : null,
    );
    await expect(f.service.upload(target, image())).rejects.toMatchObject({ status: 404 });
    expect(f.storage.delete).toHaveBeenCalledExactlyOnceWith(f.storage.put.mock.calls[0][0]);
  });

  it("keeps an object after an ambiguous metadata commit for reconciliation", async () => {
    const f = fixture();
    f.repository.attach.mockRejectedValue(new Error("sensitive metadata outage"));
    await expect(f.service.upload(target, image())).rejects.toThrow(/^unavailable$/);
    expect(f.storage.delete).not.toHaveBeenCalled();
    expect(f.recordOrphanCandidate).toHaveBeenCalledExactlyOnceWith({
      key: f.storage.put.mock.calls[0][0],
      writeId: f.storage.put.mock.calls[0][2],
      reason: "attachment_uncertain",
    });
  });

  it("records failed cleanup for an object known to be unattached", async () => {
    const f = fixture();
    f.repository.attach.mockResolvedValue(null);
    f.storage.delete.mockRejectedValue(new Error("sensitive cleanup outage"));
    await expect(f.service.upload(target, image())).rejects.toThrow(/^unavailable$/);
    expect(f.recordOrphanCandidate).toHaveBeenCalledExactlyOnceWith({
      key: f.storage.put.mock.calls[0][0],
      writeId: f.storage.put.mock.calls[0][2],
      reason: "cleanup_failed",
    });
  });

  it("redacts provider failures and tracks an uncertain upload without attaching it", async () => {
    const f = fixture();
    f.storage.put.mockRejectedValue(new Error("sensitive provider response"));
    await expect(f.service.upload(target, image())).rejects.toThrow(/^unavailable$/);
    expect(f.repository.attach).not.toHaveBeenCalled();
    expect(f.storage.delete).not.toHaveBeenCalled();
    expect(f.recordOrphanCandidate).toHaveBeenCalledExactlyOnceWith({
      key: f.storage.put.mock.calls[0][0],
      writeId: f.storage.put.mock.calls[0][2],
      reason: "upload_uncertain",
    });
  });

  it("does not touch an existing object when the conditional write conflicts", async () => {
    const f = fixture();
    f.storage.put.mockRejectedValue(new PrivateFileError("object_conflict"));
    await expect(f.service.upload(target, image())).rejects.toMatchObject({ status: 409 });
    expect(f.recordOrphanCandidate).not.toHaveBeenCalled();
    expect(f.storage.delete).not.toHaveBeenCalled();
    expect(f.repository.attach).not.toHaveBeenCalled();
  });

  it("propagates a safe error if presigning fails", async () => {
    const f = fixture();
    f.storage.signGet.mockRejectedValue(new Error("sensitive signed URL"));
    await expect(f.service.download(BigInt(1))).rejects.toThrow(/^unavailable$/);
  });
});
