import { describe, expect, it, vi } from "vitest";

import { createAuthorization } from "@/lib/authorization";
import { resourceAllows } from "@/lib/authorization/policy";
import { toPrivateFileAccess } from "@/lib/authorization/private-files";
import type { ActiveActor, Role } from "@/lib/authorization/types";
import type { PrivateFile } from "@/lib/private-files/contracts";
import { canDownload, canUpload } from "@/lib/private-files/policy";
import { createPrivateFileService } from "@/lib/private-files/service";

vi.mock("server-only", () => ({}));

function issueActor(userId: string, role: Role) {
  return createAuthorization(async () => ({ userId, expiresAt: new Date(Date.now() + 60_000) }), {
    findProfile: async () => ({ userId, role, status: "active", shopperApproved: true }),
  }).requireActiveAccount();
}

describe("PB-11 compatibility", () => {
  const scope = { customerId: "customer", shopperId: "shopper", writable: true };
  const grantedScope = {
    ...scope,
    grants: [{ userId: "admin", permission: "evidence:review" as const }],
  };

  it("passes through authoritative ownership and lifecycle without broadening PB-11 checks", async () => {
    const shopper = await issueActor("shopper", "shopper");
    const mapped = toPrivateFileAccess(shopper.userId, shopper, scope);
    if (!mapped) throw new Error("Fixture actor must be eligible");
    expect(canDownload(shopper.userId, mapped)).toBe(true);
    expect(canDownload("unrelated-user", mapped)).toBe(false);
    expect(canUpload(shopper.userId, "receipt", mapped)).toBe(true);
    expect(canUpload(shopper.userId, "payment", mapped)).toBe(false);
    const locked = toPrivateFileAccess(shopper.userId, shopper, { ...scope, writable: false });
    expect(locked && canUpload(shopper.userId, "refund", locked)).toBe(false);
  });

  it("requires an explicit evidence grant for the same administrator", async () => {
    const admin = await issueActor("admin", "admin");
    for (const grants of [
      [],
      [{ userId: "other-admin", permission: "evidence:review" as const }],
      [{ userId: admin.userId, permission: "disputes:review" as const }],
    ]) {
      const access = toPrivateFileAccess(admin.userId, admin, { ...scope, grants });
      expect(access && canDownload(admin.userId, access)).toBe(false);
    }
    const mapped = toPrivateFileAccess(admin.userId, admin, grantedScope);
    if (!mapped) throw new Error("Fixture actor must be eligible");
    expect(canDownload(admin.userId, mapped)).toBe(true);
    expect(canUpload(admin.userId, "receipt", mapped)).toBe(false);
  });

  it("rejects parsed and cloned actors even with a matching grant", async () => {
    const admin = await issueActor("admin", "admin");
    for (const forged of [JSON.parse(JSON.stringify(admin)) as ActiveActor, { ...admin }]) {
      expect(resourceAllows(forged, "evidence:review", grantedScope)).toBe(false);
      expect(toPrivateFileAccess(admin.userId, forged, grantedScope)).toBeNull();
    }
  });

  it("rejects cross-user context reuse and freezes issued role and identity", async () => {
    const admin = await issueActor("admin", "admin");
    expect(Reflect.set(admin, "userId", "other-admin")).toBe(false);
    expect(Reflect.set(admin, "role", "customer")).toBe(false);
    expect(toPrivateFileAccess("other-admin", admin, grantedScope)).toBeNull();
  });

  it.each(["purged", "unattached"] as const)(
    "keeps %s evidence inaccessible even to a granted admin",
    async (state) => {
      const admin = await issueActor("admin", "admin");
      const access = toPrivateFileAccess(admin.userId, admin, grantedScope);
      if (!access) throw new Error("Fixture actor must be eligible");
      const file: PrivateFile = {
        id: BigInt(1),
        paymentId: BigInt(2),
        receiptId: null,
        refundId: null,
        uploadedBy: "customer",
        objectKey: "evidence/aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa",
        mimeType: "image/png",
        byteCount: 100,
        purgedAt: null,
        createdAt: new Date(0),
      };
      if (state === "purged") {
        file.purgedAt = new Date();
        file.objectKey = null;
      }
      const signGet = vi.fn();
      const service = createPrivateFileService({
        session: async () => ({ userId: admin.userId }),
        repository: {
          getUploadAccess: vi.fn(),
          attach: vi.fn(),
          getDownloadAccess: async () => ({
            file:
              state === "unattached"
                ? ({ ...file, paymentId: null } as unknown as PrivateFile)
                : file,
            access,
          }),
        },
        storage: { put: vi.fn(), delete: vi.fn(), signGet },
        recordOrphanCandidate: vi.fn(),
      });
      await expect(service.download(BigInt(1))).rejects.toMatchObject({ status: 404 });
      expect(signGet).not.toHaveBeenCalled();
    },
  );
});
