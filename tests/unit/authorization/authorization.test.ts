import { describe, expect, it, vi } from "vitest";

import { createAuthorization } from "@/lib/authorization";
import {
  checkAuthorization,
  withActionAuthorization,
  withApiAuthorization,
} from "@/lib/authorization/errors";
import { newCustomerProfile } from "@/lib/authorization/policy";
import type { AccountProfile, VerifiedSession } from "@/lib/authorization/types";

vi.mock("server-only", () => ({}));

const profile: AccountProfile = {
  userId: "account-1",
  role: "customer",
  status: "active",
  shopperApproved: false,
};
const activeSession = () => ({ userId: profile.userId, expiresAt: new Date(Date.now() + 60_000) });

function fixture(overrides: Partial<AccountProfile> = {}) {
  const session = vi
    .fn<() => Promise<VerifiedSession | null>>()
    .mockImplementation(async () => activeSession());
  const findProfile = vi
    .fn<(userId: string) => Promise<AccountProfile | null>>()
    .mockResolvedValue({ ...profile, ...overrides });
  return { authorization: createAuthorization(session, { findProfile }), session, findProfile };
}

describe("authoritative session and eligibility", () => {
  it.each(["missing", "invalid", "revoked"])(
    "denies a %s session rejected by the verifier",
    async () => {
      const { authorization, session, findProfile } = fixture();
      session.mockResolvedValue(null);
      await expect(authorization.requireActiveAccount()).rejects.toMatchObject({
        code: "unauthenticated",
      });
      expect(findProfile).not.toHaveBeenCalled();
    },
  );

  it.each([new Date(0), new Date("invalid")])("denies an unusable expiry", async (expiresAt) => {
    const { authorization, session } = fixture();
    session.mockResolvedValue({ userId: profile.userId, expiresAt });
    await expect(authorization.requireActiveAccount()).rejects.toMatchObject({
      code: "unauthenticated",
    });
  });

  it("keeps identity separate from account eligibility", async () => {
    const { authorization, findProfile } = fixture();
    findProfile.mockResolvedValue(null);
    await expect(authorization.requireAuthentication()).resolves.toEqual({
      userId: profile.userId,
    });
    expect(findProfile).not.toHaveBeenCalled();
    await expect(authorization.requireActiveAccount()).rejects.toMatchObject({ code: "forbidden" });
  });

  it("resolves a valid session using only its trusted identity", async () => {
    const { authorization, findProfile } = fixture();
    await expect(authorization.requireActiveAccount()).resolves.toEqual({
      userId: profile.userId,
      role: "customer",
      accountStatus: "active",
    });
    expect(findProfile).toHaveBeenCalledExactlyOnceWith(profile.userId);
  });

  it.each([
    { role: "superuser" },
    { role: "guest" },
    { role: null },
    { status: null },
    { status: "suspended" },
    { status: "closed" },
    { status: "unexpected" },
    { userId: "different-user" },
    { role: "shopper", shopperApproved: false },
  ])("denies an incomplete or ineligible profile %j", async (overrides) => {
    await expect(fixture(overrides).authorization.requireActiveAccount()).rejects.toMatchObject({
      code: "forbidden",
    });
  });

  it.each(["session", "findProfile"] as const)(
    "fails closed when %s throws, without exposing details",
    async (dependency) => {
      const f = fixture();
      f[dependency].mockRejectedValue(new Error("sensitive infrastructure diagnostics"));
      const result = await checkAuthorization(f.authorization.requireActiveAccount);
      expect(result).toEqual({
        ok: false,
        error: {
          status: 503,
          code: "unavailable",
          message: "Authorization is temporarily unavailable.",
        },
      });
    },
  );

  it("applies role, approval and suspension changes to the same verified session", async () => {
    const { authorization, session, findProfile } = fixture({
      role: "shopper",
      shopperApproved: true,
    });
    session.mockResolvedValue(activeSession());
    await expect(authorization.requireRole("shopper")).resolves.toMatchObject({ role: "shopper" });
    findProfile.mockResolvedValueOnce({ ...profile, role: "shopper", shopperApproved: false });
    await expect(authorization.requireRole("shopper")).rejects.toMatchObject({ code: "forbidden" });
    findProfile.mockResolvedValueOnce(profile);
    await expect(authorization.requireRole("shopper")).rejects.toMatchObject({ code: "forbidden" });
    findProfile.mockResolvedValueOnce({ ...profile, status: "suspended" });
    await expect(authorization.requireActiveAccount()).rejects.toMatchObject({ code: "forbidden" });
    expect(findProfile).toHaveBeenCalledTimes(4);
  });
});

describe("role and resource permissions", () => {
  it("allows a customer to manage their own protected resource", async () => {
    const { authorization } = fixture();
    await expect(
      authorization.requirePermission("addresses:manage", async () => ({
        ownerId: profile.userId,
      })),
    ).resolves.toMatchObject({ actor: { userId: profile.userId } });
  });

  it.each(["products:manage", "administration:access"] as const)(
    "denies a customer permission %s before reading resource data",
    async (permission) => {
      const { authorization } = fixture();
      const lookup = vi.fn();
      await expect(authorization.requirePermission(permission, lookup)).rejects.toMatchObject({
        code: "forbidden",
      });
      expect(lookup).not.toHaveBeenCalled();
    },
  );

  it("conceals another customer's order and a missing order identically", async () => {
    const { authorization } = fixture();
    for (const order of [null, { customerId: "other-customer" }]) {
      await expect(
        authorization.requirePermission("orders:view-own", async () => order),
      ).rejects.toMatchObject({ code: "not_found" });
    }
  });

  it("allows an approved shopper to manage their products and read their assigned order", async () => {
    const { authorization } = fixture({ role: "shopper", shopperApproved: true });
    for (const permission of ["products:manage", "orders:view-assigned"] as const) {
      await expect(
        authorization.requirePermission(permission, async () => ({ shopperId: profile.userId })),
      ).resolves.toMatchObject({ actor: { role: "shopper" } });
    }
  });

  it("conceals unrelated orders and denies administrative access for shoppers", async () => {
    const { authorization } = fixture({ role: "shopper", shopperApproved: true });
    await expect(
      authorization.requirePermission("orders:view-assigned", async () => ({
        shopperId: "unrelated",
      })),
    ).rejects.toMatchObject({ code: "not_found" });
    await expect(authorization.requireRole("admin")).rejects.toMatchObject({ code: "forbidden" });
  });

  it("allows an admin only with the exact grant for the resolved resource", async () => {
    const { authorization } = fixture({ role: "admin" });
    await expect(
      authorization.requirePermission("accounts:manage-status", async () => ({
        grants: [{ userId: profile.userId, permission: "accounts:manage-status" as const }],
      })),
    ).resolves.toMatchObject({ actor: { role: "admin" } });

    for (const grants of [
      [],
      [{ userId: profile.userId, permission: "disputes:review" as const }],
      [{ userId: "different-admin", permission: "evidence:review" as const }],
    ]) {
      await expect(
        authorization.requirePermission("evidence:review", async () => ({ grants })),
      ).rejects.toMatchObject({ code: "not_found" });
    }
    await expect(
      authorization.requirePermission("orders:view-own", async () => ({
        customerId: profile.userId,
      })),
    ).rejects.toMatchObject({ code: "forbidden" });
  });

  it.each(["admin", "shopper"])(
    "uses a fixed customer default even when registration requests %s",
    async (role) => {
      const submitted = { userId: "forged-account", role, status: "active", shopperApproved: true };
      expect(Reflect.apply(newCustomerProfile, undefined, [profile.userId, submitted])).toEqual({
        userId: profile.userId,
        role: "customer",
        status: "active",
      });
    },
  );
});

describe("direct HTTP and server action boundaries", () => {
  it("returns 401 and 403 without invoking the protected handler", async () => {
    const { authorization, session } = fixture();
    const handler = vi.fn(() => Response.json({ private: true }));
    session.mockResolvedValueOnce(null);
    for (const status of [401, 403]) {
      const response = await withApiAuthorization(
        () => authorization.requireRole("admin"),
        handler,
      );
      expect(response.status).toBe(status);
      expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    }
    expect(handler).not.toHaveBeenCalled();
  });

  it("ignores forged headers and body on direct requests and checks the trusted actor", async () => {
    const { authorization, findProfile } = fixture();
    const request = new Request("https://example.invalid/api/admin", {
      method: "POST",
      headers: { "x-role": "admin", "x-user-id": "forged" },
      body: JSON.stringify({ role: "admin", userId: "forged" }),
    });
    const response = await withApiAuthorization(
      () => authorization.requireRole("admin"),
      () => new Response(request.body),
    );
    expect(response.status).toBe(403);
    expect(findProfile).toHaveBeenCalledExactlyOnceWith(profile.userId);
  });

  it("overrides public caching on a successful authorized response", async () => {
    const { authorization } = fixture();
    const response = await withApiAuthorization(
      () => authorization.requireRole("customer"),
      () =>
        Response.json(
          { allowed: true },
          {
            headers: {
              "Cache-Control": "public, max-age=300",
              "Vercel-CDN-Cache-Control": "public, s-maxage=300",
              "CDN-Cache-Control": "public, s-maxage=300",
              "Surrogate-Control": "max-age=300",
            },
          },
        ),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    for (const header of ["Vercel-CDN-Cache-Control", "CDN-Cache-Control", "Surrogate-Control"]) {
      expect(response.headers.get(header)).toBe("private, no-store");
    }
    expect(await response.json()).toEqual({ allowed: true });
  });

  it("fails with a generic 503 when an authorization error code is malformed", async () => {
    const { AuthorizationError } = await import("@/lib/authorization/errors");
    const error = new AuthorizationError("forbidden");
    Object.defineProperty(error, "code", { value: "unexpected-internal-detail" });
    const response = await withApiAuthorization(
      async () => {
        throw error;
      },
      () => new Response("private"),
    );
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      code: "unavailable",
      message: "Authorization is temporarily unavailable.",
    });
  });

  it("re-reads administrative grants for subsequent calls using the same session", async () => {
    const { authorization, session } = fixture({ role: "admin" });
    session.mockResolvedValue(activeSession());
    const lookup = vi
      .fn()
      .mockResolvedValueOnce({
        grants: [{ userId: profile.userId, permission: "evidence:review" }],
      })
      .mockResolvedValueOnce({ grants: [] });
    await expect(authorization.requirePermission("evidence:review", lookup)).resolves.toBeDefined();
    await expect(authorization.requirePermission("evidence:review", lookup)).rejects.toMatchObject({
      code: "not_found",
    });
    expect(lookup).toHaveBeenCalledTimes(2);
  });

  it("never executes the mutation on denied direct action calls", async () => {
    const { authorization, findProfile } = fixture();
    const mutate = vi.fn(async () => "saved");
    const guard = () => authorization.requireRole("customer");
    await expect(withActionAuthorization(guard, mutate)).resolves.toEqual({
      ok: true,
      value: "saved",
    });
    findProfile.mockResolvedValue({ ...profile, status: "suspended" });
    await expect(withActionAuthorization(guard, mutate)).resolves.toMatchObject({
      ok: false,
      error: { status: 403 },
    });
    expect(mutate).toHaveBeenCalledTimes(1);
  });
});
