import { betterAuth } from "better-auth";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";

import { db } from "@/db";

const googleClientId = process.env.GOOGLE_CLIENT_ID;
const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET;

export function createAuth(database: typeof db) {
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

// Normal application authentication uses the development database.
export const auth = createAuth(db);
