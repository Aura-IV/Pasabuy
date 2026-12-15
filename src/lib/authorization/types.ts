export const ROLES = ["customer", "shopper", "admin"] as const;
export type Role = (typeof ROLES)[number];
export type AccountStatus = "active" | "suspended" | "closed";

export interface VerifiedSession {
  userId: string;
  expiresAt: Date;
}

/** Return null for missing, invalid or revoked sessions. Verify against the authoritative store. */
export type ReadVerifiedSession = () => Promise<VerifiedSession | null>;

/** These fields are read from persistence, so unknown or incomplete values must be denied. */
export interface AccountProfile {
  userId: string;
  role: string | null;
  status: string | null;
  shopperApproved: boolean;
}

export interface AuthorizationRepository {
  /** Read a current profile and effective shopper approval in the same snapshot. */
  findProfile(userId: string): Promise<AccountProfile | null>;
}

declare const verifiedActor: unique symbol;

export interface ActiveActor {
  readonly [verifiedActor]: true;
  readonly userId: string;
  readonly role: Role;
  readonly accountStatus: "active";
}
