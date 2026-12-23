import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { testRequestContext } from "@/tests/setup/test-container";
import type { AdminUserId } from "@/server/domain/ids";
import { frameTypePrices, frameTypes, productFrameTypes } from "@/server/db/schema";
import { createCheckoutHarness, type CheckoutHarness } from "./checkout-harness";

// One checkout with several items: the customer pays once, staff get one order, and the order
// lists every item on its own, in cart order, with its own options and photos (ADR 0034).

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

async function frameType(name: string, productId: string, sizeId: string, priceCents: number): Promise<string> {
  const id = h.c.ports.random.uuid();
  const now = h.c.ports.clock.now();
  await testDb.db.insert(frameTypes).values({ id, name, description: "", active: true, sort: 0, createdAt: now, updatedAt: now });
  await testDb.db.insert(frameTypePrices).values({ frameTypeId: id, sizeId, priceCents });
  await testDb.db.insert(productFrameTypes).values({ productId, frameTypeId: id });
  return id;
}

describe("createOrder with several items", () => {
  it("places one order whose items stay separate, in cart order, each with its own options and photos", async () => {
    const { product, size, colour } = await h.product({ priceCents: 549_000 });
    const glass = await frameType("Glass", product.id, size.id, 120_000);
    const teak = await frameType("Teak", product.id, size.id, 200_000);
    const wallArt = await h.line({ priceCents: 300_000, qty: 2 });
    const [first, second] = [await h.photo(), await h.photo()];
    const frame = { productId: product.id, sizeId: size.id, colourId: colour.id, qty: 1 };
    const input = [
      { ...frame, frameTypeId: glass, photoUploadIds: [first], personalisation: { names: "Amma & Thaththa" } },
      { ...frame, frameTypeId: teak, photoUploadIds: [second], personalisation: { names: "Nimali & Kasun" }, instructions: "Black and white" },
      wallArt,
    ];

    await h.c.checkout.orders.createOrder(h.rc, h.input(input), h.cart);

    const placed = await h.orders();
    expect(placed).toHaveLength(1);
    const order = placed[0];
    expect(order?.subtotalCents).toBe(669_000 + 749_000 + 2 * 300_000);

    const admin = await h.f.makeAdmin({ role: "owner" });
    const view = await h.c.orders.query.get(testRequestContext({ type: "admin", id: admin.id as AdminUserId, role: "owner" }), { orderId: order?.id ?? "" });
    expect(view.items.map((i) => [i.frameTypeName, i.qty, i.unitPriceCents, i.personalisation, i.instructions])).toEqual([
      ["Glass", 1, 669_000, { names: "Amma & Thaththa" }, null],
      ["Teak", 1, 749_000, { names: "Nimali & Kasun" }, "Black and white"],
      [null, 2, 300_000, { names: "Nimali & Kasun" }, null],
    ]);
    // Each item keeps its own photo, and the download names follow the item's place in the order.
    expect(view.items.map((i) => i.photos.map((p) => [p.uploadId, p.fileName]))).toEqual([
      [[first, `${order?.number}_item1_photo1.jpg`]],
      [[second, `${order?.number}_item2_photo1.jpg`]],
      [[wallArt.photoUploadIds[0], `${order?.number}_item3_photo1.jpg`]],
    ]);
  });
});
