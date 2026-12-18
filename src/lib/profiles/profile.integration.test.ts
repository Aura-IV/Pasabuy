import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";
import type { PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import * as addressRoutes from "@/app/api/profile/addresses/[id]/route";
import { PUT } from "@/app/api/profile/addresses/[id]/default/route";
import * as collection from "@/app/api/profile/addresses/route";
import * as profileRoutes from "@/app/api/profile/route";
import { deliveryAddresses, sessions, userProfiles, users } from "@/db/schema";
import { testDb, testPool } from "@/db/test";
import { auth } from "@/lib/auth";
import { createAuth } from "@/lib/auth-config";
import { verifyMailbox } from "@/lib/auth-verification";

vi.mock("server-only", () => ({}));
vi.mock("@/db", async () => ({ db: (await import("@/db/test")).testDb }));

const origin = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
const fixtureIds: string[] = [];

async function register() {
  const email = randomUUID() + "@example.com";
  const password = randomUUID();
  let token = "";
  const fixtureAuth = createAuth(testDb, async ({ text }) => {
    token = new URL(text.split(" ").at(-1)!).hash.slice("#token=".length);
  });
  const signup = await fixtureAuth.api.signUpEmail({
    body: { name: "Profile fixture", email, password },
    headers: new Headers({ origin }),
  });
  const userId = signup.user.id;
  fixtureIds.push(userId);
  await verifyMailbox(token);
  const result = await auth.api.signInEmail({
    body: { email, password },
    headers: new Headers({ origin }),
    returnHeaders: true,
  });
  const cookie = result.headers
    .getSetCookie()
    .map((header) => header.split(";")[0])
    .join("; ");
  return { userId, cookie };
}

function request(cookie = "", method = "GET", body?: object, requestOrigin = origin) {
  return new Request(origin + "/api/profile", {
    method,
    headers: { cookie, origin: requestOrigin, "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
}

const context = (id: string) => ({ params: Promise.resolve({ id }) });
const input = {
  label: "Home",
  recipient: "Synthetic Recipient",
  phone: "+639171234567",
  line1: "1 Test Street",
  barangay: "Test Barangay",
  city: "Manila",
  province: "Metro Manila",
  postalCode: "1000",
};

async function create(cookie: string, label: string) {
  const response = await collection.POST(request(cookie, "POST", { ...input, label }));
  expect(response.status).toBe(201);
  return (await response.json()) as { id: string; isDefault: boolean };
}

async function waitForBlockedQuery(client: PoolClient, ...parts: string[]) {
  await vi.waitFor(
    async () => {
      await client.query("SELECT pg_stat_clear_snapshot()");
      const result = await client.query<{ query: string }>(
        "SELECT query FROM pg_stat_activity WHERE datname = current_database() AND pid <> pg_backend_pid() AND wait_event_type = 'Lock'",
      );
      expect(result.rows.some((row) => parts.every((part) => row.query.includes(part)))).toBe(true);
    },
    { timeout: 5000 },
  );
}

describe("PB-10 with PostgreSQL and Better Auth", () => {
  let owner: Awaited<ReturnType<typeof register>>;
  let other: Awaited<ReturnType<typeof register>>;

  beforeAll(async () => {
    owner = await register();
    other = await register();
  });

  afterAll(async () => {
    try {
      for (const userId of fixtureIds) {
        await testDb.delete(deliveryAddresses).where(eq(deliveryAddresses.ownerId, userId));
        await testDb.delete(userProfiles).where(eq(userProfiles.userId, userId));
        await testDb.delete(users).where(eq(users.id, userId));
      }
    } finally {
      await testPool.end();
    }
  });

  it("provisions a fixed customer, retrieves a private profile, and saves allowed fields", async () => {
    const [profile] = await testDb
      .select()
      .from(userProfiles)
      .where(eq(userProfiles.userId, owner.userId));
    expect(profile).toMatchObject({ role: "customer", status: "active" });
    const updated = await profileRoutes.PATCH(
      request(owner.cookie, "PATCH", {
        displayName: "New name",
        phone: "+639171234567",
      }),
    );
    expect(updated.status).toBe(200);
    const response = await profileRoutes.GET(request(owner.cookie));
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("vercel-cdn-cache-control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ displayName: "New name", phone: "+639171234567" });
  });

  it("rejects invalid inputs, authority fields, cross-origin requests, and oversized bodies", async () => {
    for (const body of [
      { displayName: "Name", phone: "?invalid" },
      { displayName: "Name", phone: null, role: "admin" },
      { displayName: "Name", phone: null, status: "active", userId: other.userId },
    ]) {
      expect((await profileRoutes.PATCH(request(owner.cookie, "PATCH", body))).status).toBe(400);
    }
    expect(
      (await collection.POST(request(owner.cookie, "POST", { ...input, ownerId: other.userId })))
        .status,
    ).toBe(400);
    expect(
      (await collection.POST(request(owner.cookie, "POST", { ...input, postalCode: "00000" })))
        .status,
    ).toBe(400);
    expect(
      (
        await profileRoutes.PATCH(
          request(
            owner.cookie,
            "PATCH",
            { displayName: "Name", phone: null },
            "https://untrusted.example",
          ),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await profileRoutes.PATCH(
          request(owner.cookie, "PATCH", { displayName: "a".repeat(9000), phone: null }),
        )
      ).status,
    ).toBe(413);
  });

  it("denies a pre-existing valid session when the current mailbox is unverified", async () => {
    const legacy = await register();
    await testDb.update(users).set({ emailVerified: false }).where(eq(users.id, legacy.userId));
    expect((await profileRoutes.GET(request(legacy.cookie))).status).toBe(401);
    expect((await collection.POST(request(legacy.cookie, "POST", input))).status).toBe(401);
  });

  it("rejects missing and revoked sessions and suspended or closed profiles", async () => {
    expect((await profileRoutes.GET(request())).status).toBe(401);
    const revoked = await register();
    await auth.api.signOut({ headers: new Headers({ cookie: revoked.cookie, origin }) });
    expect((await profileRoutes.GET(request(revoked.cookie))).status).toBe(401);
    for (const status of ["suspended", "closed"]) {
      const user = await register();
      await testDb.update(userProfiles).set({ status }).where(eq(userProfiles.userId, user.userId));
      expect((await profileRoutes.GET(request(user.cookie))).status).toBe(403);
      expect((await collection.POST(request(user.cookie, "POST", input))).status).toBe(403);
    }
  });

  it("fails closed for a missing profile and reconciles synthetic users idempotently under concurrency", async () => {
    const target = await register();
    const secondTarget = await register();
    const privileged = await register();
    await testDb.delete(userProfiles).where(eq(userProfiles.userId, target.userId));
    await testDb.delete(userProfiles).where(eq(userProfiles.userId, secondTarget.userId));
    await testDb
      .update(userProfiles)
      .set({ role: "admin", status: "suspended" })
      .where(eq(userProfiles.userId, privileged.userId));
    expect((await profileRoutes.GET(request(target.cookie))).status).toBe(403);
    const statement = await readFile("docs/profiles/backfill-approved-users.sql", "utf8");
    const ids = [target.userId, secondTarget.userId, privileged.userId];
    const results = await Promise.all([
      testPool.query(statement, [ids]),
      testPool.query(statement, [[...ids].reverse()]),
    ]);
    expect(results.reduce((count, result) => count + (result.rowCount ?? 0), 0)).toBe(2);
    expect((await profileRoutes.GET(request(target.cookie))).status).toBe(200);
    const [preserved] = await testDb
      .select()
      .from(userProfiles)
      .where(eq(userProfiles.userId, privileged.userId));
    expect(preserved).toMatchObject({ role: "admin", status: "suspended" });
    expect((await collection.GET(request(privileged.cookie))).status).toBe(403);
  });

  it("rolls back provisioning together with a failed identity transaction", async () => {
    const id = randomUUID();
    const failure = new Error("Synthetic registration failure");
    await expect(
      testDb.transaction(async (tx) => {
        await tx.insert(users).values({ id, name: "Rollback fixture", email: id + "@example.com" });
        const [created] = await tx.select().from(userProfiles).where(eq(userProfiles.userId, id));
        expect(created?.role).toBe("customer");
        throw failure;
      }),
    ).rejects.toBe(failure);
    expect(await testDb.select().from(users).where(eq(users.id, id))).toEqual([]);
    expect(await testDb.select().from(userProfiles).where(eq(userProfiles.userId, id))).toEqual([]);
  });

  it("supports owned CRUD, rejects cross-account operations, and promotes the oldest remaining address", async () => {
    const first = await create(owner.cookie, "First");
    const second = await create(owner.cookie, "Second");
    const third = await create(owner.cookie, "Third");
    expect(first.isDefault).toBe(true);
    expect(second.isDefault).toBe(false);

    const firstRoute = context(first.id);
    expect((await addressRoutes.GET(request(other.cookie), firstRoute)).status).toBe(404);
    expect(
      (await addressRoutes.PATCH(request(other.cookie, "PATCH", input), firstRoute)).status,
    ).toBe(404);
    expect((await addressRoutes.DELETE(request(other.cookie, "DELETE"), firstRoute)).status).toBe(
      404,
    );
    expect((await PUT(request(other.cookie, "PUT"), firstRoute)).status).toBe(404);
    expect(await (await collection.GET(request(other.cookie))).json()).toEqual([]);

    const update = await addressRoutes.PATCH(
      request(owner.cookie, "PATCH", { label: "Updated" }),
      firstRoute,
    );
    expect(update.status).toBe(200);
    expect(await (await addressRoutes.GET(request(owner.cookie), firstRoute)).json()).toMatchObject(
      { label: "Updated", id: first.id, recipient: input.recipient },
    );
    // Make the highest ID the oldest while leaving a timestamp tie for the other two.
    const tied = new Date("2020-01-02T00:00:00Z");
    await testDb
      .update(deliveryAddresses)
      .set({ createdAt: tied })
      .where(eq(deliveryAddresses.ownerId, owner.userId));
    await testDb
      .update(deliveryAddresses)
      .set({ createdAt: new Date("2020-01-01T00:00:00Z") })
      .where(
        and(
          eq(deliveryAddresses.ownerId, owner.userId),
          eq(deliveryAddresses.id, BigInt(third.id)),
        ),
      );
    expect((await PUT(request(owner.cookie, "PUT"), context(second.id))).status).toBe(200);
    expect(
      (await addressRoutes.DELETE(request(owner.cookie, "DELETE"), context(second.id))).status,
    ).toBe(204);
    const remaining = await (await collection.GET(request(owner.cookie))).json();
    expect(remaining).toMatchObject([
      { id: third.id, isDefault: true },
      { id: first.id, isDefault: false },
    ]);
  });

  it("serializes concurrent initial creation and default changes, and rejects a duplicate at the database", async () => {
    const user = await register();
    const [first, second] = await Promise.all([
      create(user.cookie, "One"),
      create(user.cookie, "Two"),
    ]);
    expect([first, second].filter((address) => address.isDefault)).toHaveLength(1);
    const responses = await Promise.all(
      [first, second].map((address) => PUT(request(user.cookie, "PUT"), context(address.id))),
    );
    expect(responses.map((response) => response.status)).toEqual([200, 200]);
    const rows = await testDb
      .select()
      .from(deliveryAddresses)
      .where(eq(deliveryAddresses.ownerId, user.userId));
    expect(rows.filter((address) => address.isDefault)).toHaveLength(1);
    await expect(
      testDb.insert(deliveryAddresses).values({ ...input, ownerId: user.userId, isDefault: true }),
    ).rejects.toMatchObject({ cause: { code: "23505" } });
  });
  it("redacts provider details when registration persistence fails", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const insert = vi.spyOn(testDb, "insert").mockImplementationOnce(() => {
      throw new Error("Synthetic database details: fixture-private@example.com");
    });
    try {
      await expect(
        auth.api.signUpEmail({
          body: {
            name: "Failure fixture",
            email: randomUUID() + "@example.com",
            password: randomUUID(),
          },
          headers: new Headers({ origin }),
        }),
      ).rejects.toMatchObject({ statusCode: 422 });
      expect(consoleError).toHaveBeenCalled();
      for (const call of consoleError.mock.calls) {
        expect(call).toEqual(["[auth] Better Auth operation failed."]);
      }
    } finally {
      insert.mockRestore();
      consoleError.mockRestore();
    }
  });

  it("rejects an expired persisted session", async () => {
    const user = await register();
    await testDb
      .update(sessions)
      .set({ expiresAt: new Date(0) })
      .where(eq(sessions.userId, user.userId));
    expect((await profileRoutes.GET(request(user.cookie))).status).toBe(401);
  });

  it("preserves a closed profile and leaves users outside the approved backfill untouched", async () => {
    const excluded = await register();
    const closed = await register();
    await testDb.delete(userProfiles).where(eq(userProfiles.userId, excluded.userId));
    await testDb
      .update(userProfiles)
      .set({ status: "closed" })
      .where(eq(userProfiles.userId, closed.userId));
    const statement = await readFile("docs/profiles/backfill-approved-users.sql", "utf8");
    expect((await testPool.query(statement, [[closed.userId, randomUUID()]])).rowCount).toBe(0);
    expect((await profileRoutes.GET(request(excluded.cookie))).status).toBe(403);
    expect((await profileRoutes.GET(request(closed.cookie))).status).toBe(403);
  });

  it("rolls back the identity insert when the provisioning trigger itself fails", async () => {
    const id = randomUUID();
    const email = id + "@example.com";
    const client = await testPool.connect();
    try {
      await client.query("BEGIN");
      // A transaction-local, fixture-specific check forces an error inside the real trigger.
      await client.query(
        "ALTER TABLE public.user_profiles ADD CONSTRAINT pb10_fixture_reject CHECK (user_id <> '" +
          id +
          "'::uuid)",
      );
      await expect(
        client.query("INSERT INTO public.users (id, name, email) VALUES ($1, $2, $3)", [
          id,
          "Fixture",
          email,
        ]),
      ).rejects.toMatchObject({ code: "23514", constraint: "pb10_fixture_reject" });
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
    expect(await testDb.select().from(users).where(eq(users.id, id))).toEqual([]);
    expect(await testDb.select().from(userProfiles).where(eq(userProfiles.userId, id))).toEqual([]);
  });

  it.each(["update", "create"] as const)(
    "preserves exactly one default when deletion races with %s",
    async (operation) => {
      const user = await register();
      const first = await create(user.cookie, "Original default");
      const second = await create(user.cookie, "Remaining address");
      const [deleted, changed] = await Promise.all([
        addressRoutes.DELETE(request(user.cookie, "DELETE"), context(first.id)),
        operation === "update"
          ? addressRoutes.PATCH(
              request(user.cookie, "PATCH", { label: "Edited" }),
              context(second.id),
            )
          : collection.POST(request(user.cookie, "POST", { ...input, label: "Added" })),
      ]);
      expect(deleted.status).toBe(204);
      expect(changed.status).toBe(operation === "update" ? 200 : 201);
      const rows = await (await collection.GET(request(user.cookie))).json();
      expect(rows).toHaveLength(operation === "update" ? 1 : 2);
      expect(rows.filter((row: { isDefault: boolean }) => row.isDefault)).toEqual([
        expect.objectContaining({ id: second.id }),
      ]);
    },
  );

  it("rechecks eligibility when an address mutation waits behind a suspension", async () => {
    const user = await register();
    const client = await testPool.connect();
    let response: Promise<Response> | undefined;
    try {
      await client.query("BEGIN");
      await client.query(
        "UPDATE public.user_profiles SET status = 'suspended' WHERE user_id = $1",
        [user.userId],
      );
      response = collection.POST(request(user.cookie, "POST", input));
      await waitForBlockedQuery(client, 'from "user_profiles"', "for update");
      await client.query("COMMIT");
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
    expect((await response)?.status).toBe(403);
    expect(
      await testDb
        .select()
        .from(deliveryAddresses)
        .where(eq(deliveryAddresses.ownerId, user.userId)),
    ).toEqual([]);
  });

  it("restores the prior default if the target disappears before promotion", async () => {
    const user = await register();
    const first = await create(user.cookie, "Original default");
    const target = await create(user.cookie, "Promotion target");
    const client = await testPool.connect();
    let response: Promise<Response> | undefined;
    try {
      await client.query("BEGIN");
      await client.query("DELETE FROM public.delivery_addresses WHERE id = $1 AND owner_id = $2", [
        target.id,
        user.userId,
      ]);
      response = PUT(request(user.cookie, "PUT"), context(target.id));
      await waitForBlockedQuery(client, 'update "delivery_addresses"', "is_default");
      await client.query("COMMIT");
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
    expect((await response)?.status).toBe(404);
    expect(await (await collection.GET(request(user.cookie))).json()).toEqual([
      expect.objectContaining({ id: first.id, isDefault: true }),
    ]);
  });
});
