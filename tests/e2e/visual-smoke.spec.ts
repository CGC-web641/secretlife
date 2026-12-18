import { expect, test, type Page } from "@playwright/test";

/** A fixed moment so dates, the footer year and rotating banners render the same every run. */
const FROZEN_AT = new Date("2026-12-06T10:00:00+05:30");

type SmokePage = { name: string; path: string; prepare?: (page: Page) => Promise<void> };

const PAGES: SmokePage[] = [
  { name: "home", path: "/" },
  { name: "collection-anniversary", path: "/collections/anniversary" },
  { name: "product-classic-photo-frame", path: "/products/classic-photo-frame" },
  // Checkout needs a verified customer now (prompt 03B), so signed-out runs see the sign-in page.
  // The signed-in checkout is covered by customer-account.spec.ts once e2e has a database (prompt 16).
  { name: "customer-login", path: "/login?returnTo=/checkout" },
  { name: "customer-register", path: "/register" },
  // Admin pages need a staff session now (prompt 03); signed-in admin screens are covered by
  // admin-auth.spec.ts once e2e has a database (prompt 16).
  { name: "admin-login", path: "/admin/login" },
];

test("signed-out visitors to the admin area are sent to the staff sign-in page", async ({ page }) => {
  for (const path of ["/admin", "/admin/orders", "/admin/settings/users"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/admin\/login$/);
    await expect(page.getByRole("heading", { level: 1, name: "Staff sign in" })).toBeVisible();
  }
});

/** Loads every lazy image and waits for fonts, so the full-page screenshot is complete. */
async function settle(page: Page): Promise<void> {
  await page.evaluate(async () => {
    document.querySelectorAll("img").forEach((img) => img.setAttribute("loading", "eager"));
    await document.fonts.ready;
    await Promise.all(
      Array.from(document.images)
        .filter((img) => !img.complete)
        .map((img) => new Promise((resolve) => { img.onload = img.onerror = resolve; })),
    );
  });
}

for (const p of PAGES) {
  test(`${p.name} renders without errors and matches the baseline`, async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (msg) => { if (msg.type() === "error") errors.push(msg.text()); });
    page.on("pageerror", (err) => errors.push(err.message));

    // Every page is captured signed out. The header's session check is stubbed: the e2e server
    // has no database (playwright.config.ts), and the endpoint has its own route tests.
    await page.route("**/api/account/me", (route) => route.fulfill({ json: { signedIn: false } }));
    // Page timers stay paused, so the rotating announcement bar never moves.
    await page.clock.install({ time: FROZEN_AT });
    await page.clock.pauseAt(new Date(FROZEN_AT.getTime() + 1_000));
    const response = await page.goto(p.path, { waitUntil: "networkidle" });

    expect(response?.status()).toBe(200);
    await p.prepare?.(page);
    await settle(page);

    await expect(page).toHaveScreenshot(`${p.name}.png`, { fullPage: true });
    expect(errors).toEqual([]);
  });
}
