import { expect, test, type Page } from "@playwright/test";

/** A fixed moment so dates, the footer year and rotating banners render the same every run. */
const FROZEN_AT = new Date("2026-12-06T10:00:00+05:30");

type SmokePage = { name: string; path: string; prepare?: (page: Page) => Promise<void> };

const PAGES: SmokePage[] = [
  { name: "home", path: "/" },
  { name: "collection-anniversary", path: "/collections/anniversary" },
  { name: "product-classic-photo-frame", path: "/products/classic-photo-frame" },
  {
    name: "checkout-sample-cart",
    path: "/checkout",
    prepare: async (page) => {
      await page.getByRole("button", { name: "Load sample cart" }).click();
      await expect(page.getByRole("heading", { level: 1, name: "Your photos & personalisation" })).toBeVisible();
    },
  },
  { name: "admin", path: "/admin" },
  { name: "admin-orders", path: "/admin/orders" },
  { name: "admin-products", path: "/admin/products" },
];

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
