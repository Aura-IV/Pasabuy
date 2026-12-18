import { POST as registerRoute } from "@/app/api/register/route";
import { POST as loginRoute } from "@/app/api/login/route";
import { afterAll, describe, expect, it, vi } from "vitest";
import { createEmailVerificationToken } from "better-auth/api";
import { eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";

import { createAuth } from "@/lib/auth-config";
import { testDb, testPool } from "@/db/test";
import { sessions, userProfiles, users } from "@/db/schema";

import { allowAuthRequest } from "@/lib/auth-throttle";
import { verifyMailbox } from "@/lib/auth-verification";
import { revokeUnverifiedSessions } from "@/lib/auth-revocation";

vi.mock("server-only", () => ({}));
vi.mock("@/db", async () => ({ db: (await import("@/db/test")).testDb }));

let verificationToken = "";
let userId: string;
const auth = createAuth(testDb, async ({ text }) => {
  verificationToken = new URL(text.split(" ").at(-1)!).hash.slice("#token=".length);
});

const email = `integration-${randomUUID()}@example.com`;
const password = "StrongPassword123!";

const origin = process.env.BETTER_AUTH_URL || "http://localhost:3000";

function getCookieHeader(headers: Headers) {
  const setCookie = headers.get("set-cookie");

  if (!setCookie) {
    return "";
  }

  return setCookie
    .split(/, (?=[^ ;]+=)/)
    .map((cookie) => cookie.split(";")[0])
    .join("; ");
}

describe("Authentication Integration Tests", () => {
  let sessionCookie = "";

  it("registers a user and creates a database record", async () => {
    const { response, headers } = await auth.api.signUpEmail({
      body: {
        name: "Integration Test User",
        email,
        password,
      },
      headers: new Headers({ origin }),
      returnHeaders: true,
    });

    expect(response.user.email).toBe(email);
    expect(response.user.name).toBe("Integration Test User");

    const [createdUser] = await testDb.select().from(users).where(eq(users.email, email));

    expect(createdUser).toBeDefined();
    expect(createdUser.email).toBe(email);

    expect(getCookieHeader(headers)).toBe("");
    expect(createdUser.emailVerified).toBe(false);
    userId = createdUser.id;
  });

  it("rejects unverified sign-in, expired and tampered links, and revokes legacy sessions", async () => {
    const headers = new Headers({ origin });
    await expect(
      auth.api.signInEmail({ body: { email, password }, headers }),
    ).rejects.toMatchObject({ statusCode: 403 });
    const expired = await createEmailVerificationToken(
      process.env.BETTER_AUTH_SECRET!,
      email,
      undefined,
      -60,
      { userId },
    );
    await expect(verifyMailbox(expired)).rejects.toThrow();
    const tampered = verificationToken.split(".");
    tampered[2] = (tampered[2].startsWith("a") ? "b" : "a") + tampered[2].slice(1);
    await expect(verifyMailbox(tampered.join("."))).rejects.toThrow();
    expect((await testDb.select().from(users).where(eq(users.id, userId)))[0].emailVerified).toBe(
      false,
    );

    await testDb
      .insert(sessions)
      .values({ userId, token: randomUUID(), expiresAt: new Date(Date.now() + 60000) });
    await Promise.all([verifyMailbox(verificationToken), verifyMailbox(verificationToken)]);
    expect((await testDb.select().from(users).where(eq(users.id, userId)))[0].emailVerified).toBe(
      true,
    );
    expect(await testDb.select().from(sessions).where(eq(sessions.userId, userId))).toEqual([]);
    await Promise.all([verifyMailbox(verificationToken), verifyMailbox(verificationToken)]);
    expect(await testDb.select().from(sessions).where(eq(sessions.userId, userId))).toEqual([]);
  });

  it("logs in and retrieves the active session", async () => {
    const { response, headers } = await auth.api.signInEmail({
      body: {
        email,
        password,
      },
      headers: new Headers({ origin }),
      returnHeaders: true,
    });

    expect(response.user.email).toBe(email);

    sessionCookie = getCookieHeader(headers);
    expect(sessionCookie).not.toBe("");

    const session = await auth.api.getSession({
      headers: new Headers({
        cookie: sessionCookie,
        origin,
      }),
    });

    expect(session).not.toBeNull();
    expect(session?.user.email).toBe(email);
  });

  it("leaves a fresh verified session intact after replay and targeted revocation", async () => {
    await Promise.all([verifyMailbox(verificationToken), verifyMailbox(verificationToken)]);
    await revokeUnverifiedSessions(testDb, userId);
    expect(await testDb.select().from(sessions).where(eq(sessions.userId, userId))).toHaveLength(1);
  });

  it("shares resend limits for the normalized address across concurrent requests", async () => {
    const identity = randomUUID() + "@example.com";
    const results = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        allowAuthRequest("resend", i % 2 ? identity.toUpperCase() : identity),
      ),
    );
    expect(results.filter(Boolean)).toHaveLength(3);
  });

  it("keeps a failed delivery recoverable through a new verification email", async () => {
    const retryEmail = randomUUID() + "@example.com";
    const credentials = { name: "Delivery Fixture", email: retryEmail, password };
    let recovered = "";
    const retryAuth = createAuth(testDb, async ({ text }) => {
      if (!recoveryEnabled) throw new Error("Synthetic delivery failure");
      recovered = new URL(text.split(" ").at(-1)!).hash.slice("#token=".length);
    });
    let recoveryEnabled = false;
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const headers = new Headers({ origin });
    const signup = await retryAuth.api
      .signUpEmail({ body: credentials, headers })
      .finally(() => log.mockRestore());
    try {
      expect(signup.user.emailVerified).toBe(false);
      expect(recovered).toBe("");
      recoveryEnabled = true;
      await retryAuth.api.sendVerificationEmail({ body: { email: retryEmail } });
      expect(recovered).not.toBe("");
      await verifyMailbox(recovered);
      const session = await retryAuth.api.signInEmail({
        body: { email: retryEmail, password },
        headers,
      });
      expect(session.user.emailVerified).toBe(true);
    } finally {
      await testDb.delete(userProfiles).where(eq(userProfiles.userId, signup.user.id));
      await testDb.delete(users).where(eq(users.id, signup.user.id));
    }
  });

  it("blocks unconfigured signup and hosted-preview login before real account operations", async () => {
    const email = randomUUID() + "@example.com";
    const credentials = { name: "Preview Fixture", email, password, confirmPassword: password };
    const request = (path: string) =>
      new Request(origin + path, {
        method: "POST",
        headers: { origin, "content-type": "application/json" },
        body: JSON.stringify(credentials),
      });
    vi.stubEnv("PB06_TEST_MAIL_DIRECTORY", undefined);
    try {
      expect((await registerRoute(request("/api/register"))).status).toBe(503);
      expect(await testDb.select().from(users).where(eq(users.email, email))).toEqual([]);
      vi.stubEnv("VERCEL_ENV", "preview");
      expect((await loginRoute(request("/api/login"))).status).toBe(503);
      expect((await registerRoute(request("/api/register"))).status).toBe(503);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("logs out and invalidates the session", async () => {
    const logout = await auth.api.signOut({
      headers: new Headers({
        cookie: sessionCookie,
        origin,
      }),
    });

    expect(logout.success).toBe(true);

    const session = await auth.api.getSession({
      headers: new Headers({
        cookie: sessionCookie,
        origin,
      }),
    });

    expect(session).toBeNull();
  });

  afterAll(async () => {
    await testDb
      .delete(userProfiles)
      .where(
        eq(
          userProfiles.userId,
          testDb.select({ id: users.id }).from(users).where(eq(users.email, email)),
        ),
      );
    await testDb.delete(users).where(eq(users.email, email));
    await testPool.end();
  });
});
