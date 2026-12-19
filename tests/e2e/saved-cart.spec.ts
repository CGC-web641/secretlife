import { expect, test } from "@playwright/test";

const LINE = {
  key: "sage-1", productId: "00000000-0000-4000-8000-000000000001", sizeId: "00000000-0000-4000-8000-000000000002", colourId: "00000000-0000-4000-8000-000000000003",
  slug: "sage-botanical-print", name: "Sage Botanical Wall Art", image: "/placeholders/f-couple-oak.svg", kind: "wall_art", sizeLabel: "A4", colourName: "Oak", colourHex: "#c8a97e",
  sizePriceCents: 349_000, colourSurchargeCents: 0, discountPct: null, qty: 2, photoSlots: 0, textFields: [], photos: [], personalisation: {},
};

test("the cart survives a reload without hydration errors and reaches other tabs", async ({ page, context }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await page.evaluate((line) => localStorage.setItem("sl_cart_v1", JSON.stringify({ savedAt: Date.now(), orderKey: crypto.randomUUID(), lines: [line] })), LINE);
  await page.reload();
  await page.getByRole("button", { name: "Cart, 2 items" }).first().click();
  await expect(page.getByRole("dialog").getByText("Sage Botanical Wall Art")).toBeVisible();

  const other = await context.newPage();
  await other.goto("/");
  await expect(other.getByRole("button", { name: "Cart, 2 items" }).first()).toBeVisible();
  await page.evaluate(() => localStorage.removeItem("sl_cart_v1"));
  await expect(other.getByRole("button", { name: "Cart, 0 items" }).first()).toBeVisible();
  expect(errors).toEqual([]);
});
