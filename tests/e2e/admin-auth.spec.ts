import { expect, test } from "@playwright/test";
import { Secret, TOTP } from "otpauth";

/**
 * Full staff onboarding: invite → set password → set up TOTP (code generated here from the
 * secret the page shows) → dashboard → sign out.
 *
 * Needs a database with migrations applied and a fresh invite. Until the e2e environment has
 * one (prompt 16), run it by hand against a local database:
 *   npm run admin:create-owner -- --email owner@example.test --name "E2E Owner"
 *   E2E_ADMIN_INVITE_URL=<printed link> npm run test:e2e -- admin-auth
 */
const INVITE_URL = process.env.E2E_ADMIN_INVITE_URL;
const PASSWORD = "E2E-Frames-for-Amma-2026";

function codeFor(secret: string): string {
  return new TOTP({ secret: Secret.fromBase32(secret.replace(/\s/g, "")), algorithm: "SHA1", digits: 6, period: 30 }).generate();
}

test.describe("staff onboarding", () => {
  test.skip(!INVITE_URL, "Set E2E_ADMIN_INVITE_URL (prompt 16 wires a test database)");

  test("invite → password → 2FA → dashboard → sign out", async ({ page }) => {
    const invite = new URL(INVITE_URL ?? "");
    await page.goto(invite.pathname);
    await page.getByLabel("New password", { exact: true }).fill(PASSWORD);
    await page.getByLabel("Confirm new password").fill(PASSWORD);
    await page.getByRole("button", { name: "Set password" }).click();

    await expect(page.getByRole("heading", { level: 1, name: "Set up two-step verification" })).toBeVisible();
    await page.getByText("Can't scan? Enter the key instead").click();
    const secret = (await page.locator("p.font-mono").innerText()).trim();
    await page.getByLabel("6-digit code from the app").fill(codeFor(secret));
    await page.getByRole("button", { name: "Turn on two-step verification" }).click();

    await expect(page.getByRole("heading", { name: "Save your recovery codes" })).toBeVisible();
    await expect(page.locator("ol li")).toHaveCount(10);
    await page.getByRole("link", { name: "I've saved them. Continue" }).click();

    await expect(page).toHaveURL(/\/admin$/);
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/admin\/login$/);
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/admin\/login$/);
  });
});
