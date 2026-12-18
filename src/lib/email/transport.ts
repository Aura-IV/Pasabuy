import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { access, stat, writeFile } from "node:fs/promises";
import { isAbsolute, join } from "node:path";

export interface TransactionalEmail {
  to: string;
  subject: string;
  text: string;
}

export type EmailTransport = (message: TransactionalEmail) => Promise<void>;

export function verificationInboxFilename(email: string) {
  return createHash("sha256").update(email.toLowerCase()).digest("hex") + ".json";
}

export async function requireVerificationInbox(email: string) {
  const directory = process.env.PB06_TEST_MAIL_DIRECTORY;
  const database = new URL(process.env.DATABASE_URL ?? "postgresql://invalid");
  const origin = new URL(process.env.BETTER_AUTH_URL ?? "http://invalid");
  if (
    process.env.VERCEL === "1" ||
    process.env.VERCEL_ENV ||
    !directory ||
    !isAbsolute(directory) ||
    database.protocol !== "postgresql:" ||
    database.hostname !== "127.0.0.1" ||
    database.pathname !== "/pasabuy_test" ||
    database.search ||
    database.hash ||
    origin.protocol !== "http:" ||
    origin.hostname !== "127.0.0.1" ||
    !email.toLowerCase().endsWith("@example.com")
  ) {
    throw new Error("Transactional email delivery is not configured.");
  }
  if (!(await stat(directory)).isDirectory()) throw new Error("Verification inbox is unavailable.");
  await access(directory, constants.W_OK);
  return directory;
}

export const localEmailTransport: EmailTransport = async (message) => {
  const directory = await requireVerificationInbox(message.to);
  await writeFile(join(directory, verificationInboxFilename(message.to)), JSON.stringify(message), {
    mode: 0o600,
  });
};
