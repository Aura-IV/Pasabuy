import "server-only";

import { and, asc, eq } from "drizzle-orm";

import { db } from "@/db";
import { deliveryAddresses as addresses, sessions, userProfiles, users } from "@/db/schema";
import { auth } from "@/lib/auth";
import { requireAuthDeployment } from "@/lib/auth-deployment";
import { AuthorizationError } from "@/lib/authorization/errors";
import { resourceAllows, type Permission } from "@/lib/authorization/policy";
import { createSessionChecks, readAuthorization } from "@/lib/authorization/session";

import type { AddressInput, AddressUpdate, ProfileUpdate } from "./validation";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function withOwner<T>(
  headers: Headers,
  permission: Permission,
  write: boolean,
  work: (tx: Transaction, ownerId: string) => Promise<T>,
) {
  requireAuthDeployment();
  const verified = await readAuthorization(() =>
    auth.api.getSession({ headers, query: { disableCookieCache: true } }),
  );
  if (!verified) throw new AuthorizationError("unauthenticated");

  return db.transaction(async (tx) => {
    const lookup = tx
      .select({ emailVerified: users.emailVerified })
      .from(users)
      .where(eq(users.id, verified.user.id));
    const [identity] = await (write ? lookup.for("share") : lookup);
    if (!identity?.emailVerified) throw new AuthorizationError("unauthenticated");
    let expiresAt: Date | undefined;
    const checks = createSessionChecks(
      async () => {
        const lookup = tx
          .select({ userId: sessions.userId, expiresAt: sessions.expiresAt })
          .from(sessions)
          .where(and(eq(sessions.id, verified.session.id), eq(sessions.userId, verified.user.id)));
        const [session] = await (write ? lookup.for("share") : lookup);
        expiresAt = session?.expiresAt;
        return session ?? null;
      },
      {
        async findProfile(userId) {
          const lookup = tx
            .select({
              userId: userProfiles.userId,
              role: userProfiles.role,
              status: userProfiles.status,
            })
            .from(userProfiles)
            .where(eq(userProfiles.userId, userId));
          const [profile] = await (write ? lookup.for("update") : lookup);
          return profile ? { ...profile, shopperApproved: false } : null;
        },
      },
    );

    const actor = await checks.requireActiveAccount();
    if (!expiresAt || expiresAt.getTime() <= Date.now())
      throw new AuthorizationError("unauthenticated");
    if (!resourceAllows(actor, permission, { ownerId: actor.userId })) {
      throw new AuthorizationError("forbidden");
    }
    return work(tx, actor.userId);
  });
}

const profileFields = {
  displayName: userProfiles.displayName,
  phone: userProfiles.phone,
};
const addressFields = {
  id: addresses.id,
  label: addresses.label,
  recipient: addresses.recipient,
  phone: addresses.phone,
  line1: addresses.line1,
  line2: addresses.line2,
  barangay: addresses.barangay,
  city: addresses.city,
  province: addresses.province,
  postalCode: addresses.postalCode,
  isDefault: addresses.isDefault,
};

function publicAddress(row: Pick<typeof addresses.$inferSelect, keyof typeof addressFields>) {
  return { ...row, id: String(row.id) };
}

const owned = (ownerId: string, id: bigint) =>
  and(eq(addresses.ownerId, ownerId), eq(addresses.id, id));
const oldest = [asc(addresses.createdAt), asc(addresses.id)] as const;

function found<T>(row: T | undefined): T {
  if (!row) throw new AuthorizationError("not_found");
  return row;
}

export function getProfile(headers: Headers) {
  return withOwner(headers, "profile:manage", false, async (tx, ownerId) => {
    const [row] = await tx
      .select(profileFields)
      .from(userProfiles)
      .where(eq(userProfiles.userId, ownerId));
    return found(row);
  });
}

export function updateProfile(headers: Headers, input: ProfileUpdate) {
  return withOwner(headers, "profile:manage", true, async (tx, ownerId) => {
    const [row] = await tx
      .update(userProfiles)
      .set({ ...input, updatedAt: new Date() })
      .where(eq(userProfiles.userId, ownerId))
      .returning(profileFields);
    return found(row);
  });
}

export function listAddresses(headers: Headers) {
  return withOwner(headers, "addresses:manage", false, async (tx, ownerId) => {
    const rows = await tx
      .select(addressFields)
      .from(addresses)
      .where(eq(addresses.ownerId, ownerId))
      .orderBy(...oldest);
    return rows.map(publicAddress);
  });
}

export function getAddress(headers: Headers, id: bigint) {
  return withOwner(headers, "addresses:manage", false, async (tx, ownerId) => {
    const [row] = await tx.select(addressFields).from(addresses).where(owned(ownerId, id));
    return publicAddress(found(row));
  });
}

export function createAddress(headers: Headers, input: AddressInput) {
  return withOwner(headers, "addresses:manage", true, async (tx, ownerId) => {
    const [existing] = await tx
      .select({ id: addresses.id })
      .from(addresses)
      .where(eq(addresses.ownerId, ownerId))
      .limit(1);
    const [row] = await tx
      .insert(addresses)
      .values({ ...input, ownerId, isDefault: !existing })
      .returning(addressFields);
    return publicAddress(row);
  });
}

export function updateAddress(headers: Headers, id: bigint, input: AddressUpdate) {
  return withOwner(headers, "addresses:manage", true, async (tx, ownerId) => {
    const [row] = await tx
      .update(addresses)
      .set({ ...input, updatedAt: new Date() })
      .where(owned(ownerId, id))
      .returning(addressFields);
    return publicAddress(found(row));
  });
}

export function deleteAddress(headers: Headers, id: bigint) {
  return withOwner(headers, "addresses:manage", true, async (tx, ownerId) => {
    const [deleted] = await tx
      .delete(addresses)
      .where(owned(ownerId, id))
      .returning({ isDefault: addresses.isDefault });
    if (found(deleted).isDefault) {
      const [next] = await tx
        .select({ id: addresses.id })
        .from(addresses)
        .where(eq(addresses.ownerId, ownerId))
        .orderBy(...oldest)
        .limit(1);
      if (next) {
        await tx
          .update(addresses)
          .set({ isDefault: true, updatedAt: new Date() })
          .where(owned(ownerId, next.id));
      }
    }
  });
}

export function setDefaultAddress(headers: Headers, id: bigint) {
  return withOwner(headers, "addresses:manage", true, async (tx, ownerId) => {
    const [target] = await tx.select(addressFields).from(addresses).where(owned(ownerId, id));
    if (found(target).isDefault) return publicAddress(target);

    await tx
      .update(addresses)
      .set({ isDefault: false, updatedAt: new Date() })
      .where(and(eq(addresses.ownerId, ownerId), eq(addresses.isDefault, true)));
    const [row] = await tx
      .update(addresses)
      .set({ isDefault: true, updatedAt: new Date() })
      .where(owned(ownerId, id))
      .returning(addressFields);
    return publicAddress(found(row));
  });
}
