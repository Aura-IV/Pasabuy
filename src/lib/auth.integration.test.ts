import { afterAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";

import { createAuth } from "@/lib/auth-config";
import { testDb, testPool } from "@/db/test";
import { userProfiles, users } from "@/db/schema";

const auth = createAuth(testDb);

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

    sessionCookie = getCookieHeader(headers);

    expect(sessionCookie).not.toBe("");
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
