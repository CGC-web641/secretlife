import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { productSizes } from "@/server/db/schema";
import { ValidationError } from "@/server/lib/errors";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { createCheckoutHarness, type CheckoutHarness } from "./checkout-harness";

let testDb: TestDb;
let h: CheckoutHarness;

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  h = await createCheckoutHarness(testDb.db);
});

describe("createOrder against tampering", () => {
  it.each([
    ["a total on the order", (input: Record<string, unknown>) => ({ ...input, totalCents: 1 })],
    ["a price on the order", (input: Record<string, unknown>) => ({ ...input, price: 1 })],
    ["a unit price on an item", (input: Record<string, unknown>) => ({ ...input, items: (input.items as object[]).map((i) => ({ ...i, unitPrice: 1 })) })],
    ["a price on an item", (input: Record<string, unknown>) => ({ ...input, items: (input.items as object[]).map((i) => ({ ...i, priceCents: 1 })) })],
  ])("rejects %s (strict schema)", async (_name, tamper) => {
    const input = h.input([await h.line()]) as unknown as Record<string, unknown>;
    await expect(h.c.checkout.orders.createOrder(h.rc, tamper(input), h.cart)).rejects.toBeInstanceOf(ValidationError);
    expect(await h.orders()).toHaveLength(0);
  });

  it("charges the price read inside the transaction, not the one quoted earlier", async () => {
    const line = await h.line({ priceCents: 500_000 });
    const quoted = await h.c.pricing.quotes.quote({ items: [{ productId: line.productId, sizeId: line.sizeId, colourId: line.colourId, qty: 1 }] });
    expect(quoted.totalCents).toBe(540_000);
    await testDb.db.update(productSizes).set({ priceCents: 600_000 }).where(and(eq(productSizes.productId, line.productId), eq(productSizes.sizeId, line.sizeId)));

    await h.c.checkout.orders.createOrder(h.rc, h.input([line]), h.cart);

    const [order] = await h.orders();
    expect(order?.totalCents).toBe(640_000);
    expect((await h.items(order?.id ?? ""))[0]?.unitPriceCents).toBe(600_000);
  });

});
