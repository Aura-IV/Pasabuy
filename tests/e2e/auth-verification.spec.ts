import { randomUUID } from "node:crypto";

import { expect, test } from "@playwright/test";
import { readVerificationLink } from "./verification-inbox";

test("registers, verifies a mailbox, signs in freshly, accesses the profile and signs out", async ({
  page,
  baseURL,
}) => {
  test.skip(!process.env.PB10_E2E_DATABASE_URL, "Requires disposable loopback PostgreSQL");

  const email = randomUUID() + "@example.com";
  const password = randomUUID();
  await page.goto("/register");
  await page.getByLabel("Full name").fill("Verification Fixture");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Confirm password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Verify your email" })).toBeVisible();
  await expect(page.getByRole("status")).toContainText("check your inbox");

  const blocked = await page.request.post("/api/login", {
    headers: { Origin: baseURL! },
    data: { email, password },
  });
  expect(blocked.status()).toBe(401);
  const denied = await page.request.get("/api/profile");
  expect(denied.status()).toBe(401);

  await readVerificationLink(email);
  const blockedDirect = await page.request.post("/api/auth/send-verification-email", {
    headers: { Origin: baseURL! },
    data: { email },
  });
  expect(blockedDirect.status()).toBe(404);
  const missing = await page.request.post("/api/email/resend", {
    headers: { Origin: baseURL! },
    data: { email: randomUUID() + "@example.com" },
  });
  expect(missing.status()).toBe(202);
  const resendForm = page.getByRole("form", { name: "Resend verification email" });
  await resendForm.getByRole("textbox", { name: "Email address" }).fill(email);
  await page.getByRole("button", { name: "Resend verification email" }).click();
  await expect(page.getByRole("status")).toHaveText((await missing.json()).message);
  const link = await readVerificationLink(email);
  await page.goto("/login");
  const response = await page.goto(link.href);
  expect(response?.headers()["referrer-policy"]).toBe("no-referrer");
  await page.getByRole("button", { name: "Verify email", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Email verified. Sign in to continue.");
  expect(new URL(page.url()).hash).toBe("");
  expect((await page.request.get("/api/profile")).status()).toBe(401);

  await page.getByRole("link", { name: "Sign in" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL(/\/$/);
  expect((await page.request.get("/api/profile")).status()).toBe(200);
  await page.getByRole("button", { name: /log ?out/i }).click();
  await expect.poll(async () => (await page.request.get("/api/profile")).status()).toBe(401);
});
