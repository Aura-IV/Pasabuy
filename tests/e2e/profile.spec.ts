import { randomUUID } from "node:crypto";

import { expect, test } from "@playwright/test";
import { readVerificationLink } from "./verification-inbox";

test("a customer can edit their profile and manage default delivery addresses", async ({
  page,
  baseURL,
}) => {
  test.skip(!process.env.PB10_E2E_DATABASE_URL, "Requires disposable loopback PostgreSQL");

  await page.goto("/profile");
  await expect(page).toHaveURL(/\/login$/);

  const password = randomUUID();
  const email = randomUUID() + "@example.com";
  const created = await page.request.post("/api/register", {
    headers: { Origin: baseURL! },
    data: {
      name: "Browser Fixture",
      email,
      password,
      confirmPassword: password,
    },
  });
  expect(created.ok()).toBe(true);
  const link = await readVerificationLink(email);
  const verified = await page.request.post("/api/email/verify", {
    headers: { Origin: baseURL! },
    data: { token: new URLSearchParams(link.hash.slice(1)).get("token") },
  });
  expect(verified.status()).toBe(200);
  const signedIn = await page.request.post("/api/login", {
    headers: { Origin: baseURL! },
    data: { email, password },
  });
  expect(signedIn.status()).toBe(200);

  await page.setViewportSize({ width: 390, height: 844 });
  const profilePage = await page.goto("/profile");
  expect(profilePage?.headers()["cache-control"]).toContain("no-store");
  await expect(page.getByRole("heading", { name: "Profile and delivery addresses" })).toBeVisible();
  await expect(page.getByText("You have no saved addresses.")).toBeVisible();
  await page.getByLabel("Display name").fill("New browser name");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByRole("status")).toHaveText("Profile saved.");

  async function add(label: string) {
    await page.getByRole("button", { name: "Add address" }).click();
    await page.getByLabel("Address label").fill(label);
    await page.getByLabel("Recipient").fill("Browser Recipient");
    await page.getByLabel("Delivery phone").fill("+639171234567");
    await page.getByLabel("Street address").fill("1 Browser Street");
    await page.getByLabel("City or municipality").fill("Manila");
    await page.getByLabel("Province").fill("Metro Manila");
    await page.getByLabel("Postal code").fill("1000");
    await page.getByRole("button", { name: "Save address" }).click();
    await expect(page.getByRole("article", { name: label })).toBeVisible();
  }

  const addButton = page.getByRole("button", { name: "Add address" });
  await addButton.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Address label")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Recipient")).toBeFocused();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(addButton).toBeFocused();

  await page.route(
    "**/api/profile/addresses",
    async (route) => {
      await route.fulfill({
        status: 400,
        json: { message: "Invalid request.", fields: { label: ["Choose a different label."] } },
      });
    },
    { times: 1 },
  );
  await addButton.click();
  const form = page.getByRole("form", { name: "New delivery address" });
  await page.getByLabel("Address label").fill("Home");
  await page.getByLabel("Recipient").fill("Browser Recipient");
  await page.getByLabel("Delivery phone").fill("+639171234567");
  await page.getByLabel("Street address").fill("1 Browser Street");
  await page.getByLabel("City or municipality").fill("Manila");
  await page.getByLabel("Province").fill("Metro Manila");
  await page.getByLabel("Postal code").fill("1000");
  await form.getByRole("button", { name: "Save address" }).click();
  await expect(page.getByLabel("Address label")).toHaveAccessibleDescription(
    "Choose a different label.",
  );
  await expect(page.getByLabel("Address label")).toHaveValue("Home");
  await form.getByRole("button", { name: "Save address" }).click();
  await expect(page.getByRole("article", { name: "Home" })).toBeVisible();
  await expect(
    page.getByRole("article", { name: "Home" }).getByText("Default", { exact: true }),
  ).toBeVisible();
  await add("Office");

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.getByRole("article", { name: "Office" }).getByRole("button", { name: "Edit" }).click();
  await page.getByLabel("Address label").fill("Work");
  await page.getByRole("button", { name: "Save address" }).click();
  const work = page.getByRole("article", { name: "Work" });
  await expect(work).toBeVisible();
  await work.getByRole("button", { name: "Set default" }).click();
  await expect(work.getByText("Default", { exact: true })).toBeVisible();

  await work.getByRole("button", { name: "Edit" }).click();
  await page.getByLabel("Address label").fill("Unsaved work");
  await page.route(
    "**/api/profile/addresses/*",
    async (route) => {
      await route.fulfill({ status: 503, json: { message: "Temporarily unavailable." } });
    },
    { times: 1 },
  );
  page.once("dialog", (dialog) => dialog.accept());
  await work.getByRole("button", { name: "Delete" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Temporarily unavailable." }),
  ).toBeVisible();
  await expect(page.getByLabel("Address label")).toHaveValue("Unsaved work");
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(work.getByRole("button", { name: "Edit" })).toBeFocused();

  page.once("dialog", (dialog) => dialog.dismiss());
  await work.getByRole("button", { name: "Delete" }).click();
  await expect(work).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await work.getByRole("button", { name: "Delete" }).click();
  await expect(work).toHaveCount(0);
  await expect(
    page.getByRole("article", { name: "Home" }).getByText("Default", { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Display name")).toHaveValue("New browser name");
});
