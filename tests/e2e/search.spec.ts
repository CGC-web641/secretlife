import { expect, test } from "@playwright/test";

test("the header search finds products by name, again from the results page", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Search products" }).click();
  await page.keyboard.type("classic photo");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/search\?q=classic\+photo$/);
  await expect(page.getByRole("link", { name: /Classic Personalised Photo Frame/ })).toBeVisible();

  await page.getByRole("button", { name: "Search products" }).click();
  await page.getByRole("searchbox", { name: "Search products by name" }).fill("no such product");
  await page.keyboard.press("Enter");
  await expect(page.getByText("No product has that name.")).toBeVisible();
});

test("the header never covers the banner, and the whole banner is shown", async ({ page }) => {
  await page.goto("/");
  const header = await page.getByRole("banner").boundingBox();
  const banner = page.getByRole("region", { name: "Promotions" }).getByRole("img");
  const box = await banner.boundingBox();
  if (!header || !box) throw new Error("header or banner is not visible");
  expect(box.y).toBeGreaterThanOrEqual(header.y + header.height - 1);
  const phone = (page.viewportSize()?.width ?? 0) < 640;
  expect(box.width / box.height).toBeCloseTo(phone ? 4 / 5 : 1200 / 628, 1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});
