import { eq } from "drizzle-orm";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";

import type { db } from "@/db";

import { users } from "@/db/schema";
import { revokeUnverifiedSessions } from "@/lib/auth-revocation";
import { localEmailTransport, type EmailTransport } from "@/lib/email/transport";

type AuthDatabase = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

export function createAuth(
  database: AuthDatabase,
  sendEmail: EmailTransport = localEmailTransport,
) {
  const googleClientId = process.env.GOOGLE_CLIENT_ID;
  const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET;

  return betterAuth({
    database: drizzleAdapter(database, {
      provider: "pg",
      usePlural: true,
    }),

    logger: {
      level: "warn",
      // Provider errors can contain SQL parameters or OAuth credentials.
      log(level) {
        if (level === "error") console.error("[auth] Better Auth operation failed.");
        if (level === "warn") console.warn("[auth] Better Auth reported a warning.");
      },
    },

    disabledPaths: [
      "/sign-up/email",
      "/sign-in/email",
      "/send-verification-email",
      "/verify-email",
    ],

    emailAndPassword: {
      requireEmailVerification: true,
      autoSignIn: false,
      enabled: true,
    },

    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: false,
      expiresIn: 30 * 60,
      autoSignInAfterVerification: false,
      async sendVerificationEmail({ user, token }) {
        const link = new URL(
          "/verify-email",
          process.env.BETTER_AUTH_URL ?? "http://localhost:3000",
        );
        link.hash = new URLSearchParams({ token }).toString();
        await sendEmail({
          to: user.email,
          subject: "Verify your Pasabuy email",
          text: "Verify your email within 30 minutes: " + link.href,
        });
      },
      async beforeEmailVerification(user) {
        const [current] = await database
          .select({ email: users.email, verified: users.emailVerified })
          .from(users)
          .where(eq(users.id, user.id))
          .for("update");
        if (!current || current.email !== user.email) throw new Error("Verification unavailable.");
        if (!current.verified) await revokeUnverifiedSessions(database, user.id);
      },
    },

    advanced: {
      database: {
        generateId: "uuid",
      },
    },

    socialProviders:
      googleClientId && googleClientSecret
        ? {
            google: {
              clientId: googleClientId,
              clientSecret: googleClientSecret,
              disableSignUp: true,
            },
          }
        : {},

    trustedOrigins: [process.env.BETTER_AUTH_URL || "http://localhost:3000"],
  });
}
