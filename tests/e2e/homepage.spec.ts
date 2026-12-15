
import { expect, test } from "@playwright/test";

test("the public homepage renders its main content and navigation", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  const response = await page.goto("/");
  expect(response?.ok()).toBe(true);
  await expect(page).toHaveTitle("Pasabuy");

  const main = page.getByRole("main");

  await expect(main.getByRole("heading", { level: 1, name: "Pasabuy" })).toBeVisible();
  await expect(
    main.getByRole("heading", { level: 2, name: "Welcome to Pasabuy!" }),
  ).toBeVisible();

  await expect(main.getByText("Log in or create an account to get started.")).toBeVisible();
  await expect(main.getByRole("link", { name: "Log in" })).toHaveAttribute("href", "/login");
  await expect(main.getByRole("link", { name: "Create account" })).toHaveAttribute(
    "href",
    "/register",
  );

  expect(pageErrors).toEqual([]);
});
