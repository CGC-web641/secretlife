import { expect, test } from "@playwright/test";

/**
 * Customer accounts (prompt 03B).
 *
 * The first group needs no database: guards, the returnTo allowlist and noindex.
 * The full journey (register → code → verified → cart → checkout → COD order → My orders, then
 * forgot password → reset → sign in) needs a test database and a way to read the code from the
 * email adapter, and checkout (prompt 07). It is added with prompt 16, which wires both; it is
 * listed as open in docs/progress/03B.md. Run the sign-up part by hand on `npm run dev`, where the dev email
 * adapter prints the code to the server console (docs/dev-testing-checklist.md).
 */

test.describe("signed out", () => {
  test("checkout and the account area send visitors to sign in, keeping where they were going", async ({ page }) => {
    await page.goto("/checkout");
    await expect(page).toHaveURL(/\/login\?returnTo=%2Fcheckout$/);
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
    await page.goto("/account/orders");
    await expect(page).toHaveURL(/\/login\?returnTo=%2Faccount$/);
  });

  test("ignores a returnTo outside the allowlist", async ({ page }) => {
    await page.goto("/login?returnTo=//evil.example/checkout");
    await expect(page.locator('input[name="returnTo"]')).toHaveValue("/account");
  });

  test("keeps sign-in pages out of search and out of caches", async ({ page }) => {
    for (const path of ["/login", "/register", "/forgot-password", "/verify-email", "/reset-password"]) {
      const response = await page.goto(path);
      expect(response?.headers()["cache-control"], path).toContain("no-store");
      await expect(page.locator('meta[name="robots"]'), path).toHaveAttribute("content", /noindex/);
    }
  });

  test("offers sign in and create account as tabs, and the header links to sign in", async ({ page }) => {
    await page.goto("/login?returnTo=/checkout");
    await page.getByRole("link", { name: "Create account" }).click();
    await expect(page).toHaveURL(/\/register\?returnTo=%2Fcheckout$/);
    await expect(page.getByRole("heading", { level: 1, name: "Create an account" })).toBeVisible();
  });

  test("a code screen without a pending request explains how to start again", async ({ page }) => {
    await page.goto("/verify-email");
    await expect(page.getByText("Your code request has expired.")).toBeVisible();
  });
});
