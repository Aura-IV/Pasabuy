import { betterAuth } from "better-auth";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";

import type { db } from "@/db";

export function createAuth(database: typeof db) {
  const googleClientId = process.env.GOOGLE_CLIENT_ID;
  const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET;

  return betterAuth({
    database: drizzleAdapter(database, {
      provider: "pg",
      usePlural: true,
    }),

    emailAndPassword: {
      enabled: true,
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
            },
          }
        : {},

    trustedOrigins: [process.env.BETTER_AUTH_URL || "http://localhost:3000"],
  });
}
