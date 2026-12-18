import { existsSync } from "node:fs";
import { readFile, unlink } from "node:fs/promises";
import { join } from "node:path";

import { expect } from "@playwright/test";
import { verificationInboxFilename, type TransactionalEmail } from "../../src/lib/email/transport";

export async function readVerificationLink(email: string) {
  const directory = process.env.PB06_TEST_MAIL_DIRECTORY;
  if (!directory) throw new Error("The synthetic verification inbox is unavailable.");
  const file = join(directory, verificationInboxFilename(email));
  await expect.poll(() => existsSync(file)).toBe(true);
  const message = JSON.parse(await readFile(file, "utf8")) as TransactionalEmail;
  await unlink(file);
  return new URL(message.text.split(" ").at(-1)!);
}
