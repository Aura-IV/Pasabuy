import { describe, expect, it, vi } from "vitest";

import { createAuthorization } from "@/lib/authorization";
import { createPageGuards } from "@/lib/authorization/route-guard";
import type { ActiveActor } from "@/lib/authorization/types";

vi.mock("server-only", () => ({}));

const guards = createPageGuards([
  { path: "/account" },
  { path: "/shopper", roles: ["shopper"] },
  { path: "/admin", roles: ["admin"] },
  { path: "/admin/reports", roles: ["customer", "admin"] },
]);

const request = (path: string, method = "GET") =>
  new Request(`https://example.invalid${path}`, { method });
const authorization = (role: "customer" | "shopper" | "admin" | null) =>
  createAuthorization(
    async () => (role ? { userId: "user-1", expiresAt: new Date(Date.now() + 60_000) } : null),
    { findProfile: async (userId) => ({ userId, role, status: "active", shopperApproved: true }) },
  );

describe("page route policy and optimistic preflight", () => {
  it.each([
    "/",
    "/login",
    "/register",
    "/api/auth/get-session",
    "/api/login",
    "/api/register",
    "/marketplace/product",
    "/favicon.ico",
    "/_next/static/a.js",
    "/administrator",
    "/shopper-guide",
  ])("leaves public and segment-adjacent paths alone: %s", (path) => {
    const hint = vi.fn(() => false);
    expect(guards.preflight(request(path), hint)).toBeUndefined();
    expect(hint).not.toHaveBeenCalled();
  });

  it.each(["/account", "/account/orders/42", "/admin/", "/shopper/campaigns"])(
    "redirects a guest on %s to a fixed same-origin login path",
    (path) => {
      const response = guards.preflight(
        request(`${path}?next=https://attacker.invalid`),
        () => false,
      );
      expect(response?.status).toBe(307);
      expect(response?.headers.get("Location")).toBe("/login");
      expect(response?.headers.get("Cache-Control")).toBe("private, no-store");
    },
  );

  it("leaves POST calls to their authoritative handler", () => {
    expect(guards.preflight(request("/account", "POST"), () => false)).toBeUndefined();
  });

  it("uses a positive hint only to continue, never to authorize a page", async () => {
    expect(guards.preflight(request("/admin"), () => true)).toBeUndefined();
    await expect(guards.authorizePage("/admin", authorization(null))).resolves.toMatchObject({
      ok: false,
      error: { status: 401 },
    });
    await expect(guards.authorizePage("/admin", authorization("shopper"))).resolves.toMatchObject({
      ok: false,
      error: { status: 403 },
    });
    await expect(guards.authorizePage("/admin", authorization("admin"))).resolves.toMatchObject({
      ok: true,
    });
  });

  it("requires an active account on account pages and the shopper role on shopper pages", async () => {
    await expect(
      guards.authorizePage("/account/orders", authorization("customer")),
    ).resolves.toMatchObject({ ok: true });
    await expect(
      guards.authorizePage("/shopper/items", authorization("customer")),
    ).resolves.toMatchObject({ ok: false, error: { status: 403 } });
    await expect(
      guards.authorizePage("/shopper/items", authorization("shopper")),
    ).resolves.toMatchObject({ ok: true });
  });

  it("does not let a broader nested rule relax parent restrictions", async () => {
    await expect(
      guards.authorizePage("/admin/reports/2026", authorization("customer")),
    ).resolves.toMatchObject({ ok: false, error: { status: 403 } });
    await expect(
      guards.authorizePage("/admin/reports/2026", authorization("admin")),
    ).resolves.toMatchObject({ ok: true });
  });

  it("enforces protected rules on case variants of registered paths", async () => {
    expect(guards.preflight(request("/AdMiN/Reports"), () => false)?.status).toBe(307);
    await expect(
      guards.authorizePage("/AdMiN/Reports", authorization("customer")),
    ).resolves.toMatchObject({ ok: false, error: { status: 403 } });
  });

  it("denies an authorization dependency returning a fabricated actor", async () => {
    const forged = { userId: "user-1", role: "admin", accountStatus: "active" } as ActiveActor;
    await expect(
      guards.authorizePage("/admin", { requireActiveAccount: async () => forged }),
    ).resolves.toMatchObject({ ok: false, error: { status: 403 } });
  });

  it.each([
    "/administrator",
    "/account/../admin",
    "/account%2fadmin",
    "//evil.invalid",
    "https://evil.invalid/admin",
  ])(
    "fails closed when a protected leaf passes an unregistered or ambiguous path: %s",
    async (path) => {
      await expect(guards.authorizePage(path, authorization("customer"))).resolves.toMatchObject({
        ok: false,
        error: { status: 403 },
      });
    },
  );

  it.each(["/login", "/register", "/api/auth", "/", "//evil.invalid", "/account/../admin"])(
    "rejects an invalid or public protected route rule: %s",
    (path) => {
      expect(() => createPageGuards([{ path }])).toThrow("Invalid protected page policy.");
    },
  );
});
