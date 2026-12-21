import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FakeHumanVerifier } from "@/server/adapters/human-check/types";
import { products } from "@/server/db/schema";
import { RateLimitedError, ValidationError } from "@/server/lib/errors";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { cartSession, createCheckoutHarness, type CheckoutHarness } from "./checkout-harness";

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

const create = (input: ReturnType<CheckoutHarness["input"]>, cart = h.cart, rc = h.rc) => h.c.checkout.orders.createOrder(rc, input, cart);

async function rejectsWith(promise: Promise<unknown>, field: string): Promise<void> {
  const error = await promise.then(() => null, (e: unknown) => e);
  expect(error).toBeInstanceOf(ValidationError);
  expect(Object.keys((error as ValidationError).fieldErrors ?? {})).toContain(field);
}

/** Nothing was written: no order, and the photos still belong to the cart. */
async function expectNothingWritten(photoIds: readonly string[]): Promise<void> {
  expect(await h.orders()).toHaveLength(0);
  expect(await h.outbox("order.received")).toHaveLength(0);
  for (const id of photoIds) expect(await h.upload(id)).toMatchObject({ ownerType: "cart", ownerRef: h.cartId });
}

describe("createOrder validation", () => {
  it.each([
    ["unverified", { status: "pending" as const, mime: null, bytes: null, sha256: null, verifiedAt: null }],
    ["rejected", { status: "rejected" as const, rejectReason: "Not an image" }],
    ["from another cart", { ownerRef: "cart-someone-else-000" }],
    ["a bank slip", { purpose: "slip" as const }],
  ])("refuses a photo that is %s and writes nothing (rollback)", async (_name, overrides) => {
    const good = await h.line();
    const bad = await h.line();
    const badPhoto = await h.photo(overrides);
    await expect(create(h.input([good, { ...bad, photoUploadIds: [badPhoto] }]))).rejects.toThrow("no longer available");
    await expectNothingWritten(good.photoUploadIds);
  });

  it("refuses a photo reused by two items", async () => {
    const a = await h.line();
    const b = await h.line();
    await rejectsWith(create(h.input([a, { ...b, photoUploadIds: a.photoUploadIds }])), "items.1.photoUploadIds");
    await expectNothingWritten([...a.photoUploadIds, ...b.photoUploadIds]);
  });

  it("refuses photos when the browser has no cart", async () => {
    const line = await h.line();
    await expect(create(h.input([line]), cartSession(null))).rejects.toThrow("no longer available");
  });

  it("refuses the wrong number of photos and missing or unknown text", async () => {
    const { product, size, colour } = await h.product({ photoSlots: 2, textFields: ["names", "date"] });
    const line = { productId: product.id, sizeId: size.id, colourId: colour.id, qty: 1, photoUploadIds: [await h.photo()], personalisation: { title: "x" } };
    const error = await create(h.input([line])).catch((e: unknown) => e);
    expect(Object.keys((error as ValidationError).fieldErrors ?? {}).sort()).toEqual(["items.0.personalisation.names", "items.0.personalisation.title", "items.0.photoUploadIds"]);
  });

  it("refuses a product that became a draft during checkout", async () => {
    const line = await h.line();
    await testDb.db.update(products).set({ status: "draft" }).where(eq(products.id, line.productId));
    await rejectsWith(create(h.input([line])), "items.0.productId");
    await expectNothingWritten(line.photoUploadIds);
  });

  it("refuses a payment method that is switched off", async () => {
    await h.setting("bank_transfer_enabled", false);
    await rejectsWith(create(h.input([await h.line()], { paymentMethod: "bank" })), "paymentMethod");
    await expect(create(h.input([await h.line()], { paymentMethod: "card" }))).resolves.toMatchObject({ method: "card" });
  });

  it("refuses a card order while PayHere is disabled (PAYHERE_MODE=disabled), and still takes bank transfer", async () => {
    h = await createCheckoutHarness(testDb.db, { cardPaymentsEnabled: false, seed: 4242 });
    await rejectsWith(create(h.input([await h.line()], { paymentMethod: "card" })), "paymentMethod");
    expect(await h.orders()).toEqual([]);
    await expect(create(h.input([await h.line()], { paymentMethod: "bank" }))).resolves.toMatchObject({ method: "bank" });
  });

  it("lists the payment methods the checkout page should offer", async () => {
    expect(await h.c.checkout.orders.paymentMethods(h.rc)).toEqual(["card", "bank"]);
    await h.setting("bank_transfer_enabled", false);
    expect(await h.c.checkout.orders.paymentMethods(h.rc)).toEqual(["card"]);
    h = await createCheckoutHarness(testDb.db, { cardPaymentsEnabled: false, seed: 4242 });
    expect(await h.c.checkout.orders.paymentMethods(h.rc)).toEqual([]);
  });

  it("refuses cash on delivery, which the shop no longer offers", async () => {
    const raw: unknown = { ...h.input([await h.line()]), paymentMethod: "cod" };
    await rejectsWith(h.c.checkout.orders.createOrder(h.rc, raw, h.cart), "paymentMethod");
  });

  it("limits orders to 5 an hour per phone", async () => {
    for (let i = 0; i < 5; i++) await create(h.input([await h.line()], { paymentMethod: "bank" }));
    await expect(create(h.input([await h.line()], { paymentMethod: "bank" }))).rejects.toBeInstanceOf(RateLimitedError);
    await expect(create(h.input([await h.line()], { paymentMethod: "bank", phone: "0712345678" }))).resolves.toBeDefined();
  });

  it("limits orders to 10 an hour per IP", async () => {
    for (let i = 0; i < 10; i++) await create(h.input([await h.line()], { paymentMethod: "bank", phone: `071 000 00${10 + i}` }));
    await expect(create(h.input([await h.line()], { paymentMethod: "bank", phone: "0719999999" }))).rejects.toBeInstanceOf(RateLimitedError);
  });

  it("never asks for a security check: checkout is for signed-in, verified customers (guide §10.3)", async () => {
    const human = new FakeHumanVerifier("good-token");
    h = await createCheckoutHarness(testDb.db, { human, seed: 99 });
    await expect(create(h.input([await h.line()]))).resolves.toBeDefined();
    expect(human.calls).toHaveLength(0);
  });

  it("refuses a needed-by date in the past or more than a year ahead", async () => {
    await rejectsWith(create(h.input([await h.line()], { neededBy: "2026-01-14" })), "neededBy");
    await rejectsWith(create(h.input([await h.line()], { neededBy: "2027-01-16" })), "neededBy");
    await expect(create(h.input([await h.line()], { neededBy: "2027-01-15" }))).resolves.toBeDefined();
  });

  it("refuses an outdated terms version", async () => {
    await rejectsWith(create(h.input([await h.line()], { termsVersion: "2020-01-01" })), "acceptTerms");
  });


  it("refuses a sold-out item even when the browser skipped the cart check, and takes it once back in stock", async () => {
    const { product, size, colour } = await h.product({ kind: "wall_art", photoSlots: 0, textFields: [], name: "Sage Print", stockQuantity: 5, soldOut: true });
    const item = { productId: product.id, sizeId: size.id, colourId: colour.id, qty: 1, photoUploadIds: [], personalisation: {} };
    const good = await h.line();
    const error = await create(h.input([good, item])).then(() => null, (e: unknown) => e);
    expect((error as ValidationError).fieldErrors).toEqual({ "items.1.productId": ["Sage Print is sold out. Remove it from your cart to continue."] });
    await expectNothingWritten(good.photoUploadIds);
    await testDb.db.update(products).set({ soldOut: false }).where(eq(products.id, product.id));
    await expect(create(h.input([good, item]))).resolves.toBeDefined();
  });
});
