import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError, UnauthorizedError } from "@/server/lib/errors";
import { CURRENT_TERMS } from "@/shared/legal/terms-versions";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { testRequestContext } from "@/tests/setup/test-container";
import type { CustomerId } from "@/server/domain/ids";
import { frameTypePrices, frameTypes, productFrameTypes } from "@/server/db/schema";
import { createCheckoutHarness, type CheckoutHarness } from "./checkout-harness";

let testDb: TestDb;
let h: CheckoutHarness;
const HOUR = 3_600_000;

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

const place = (input: Parameters<CheckoutHarness["input"]>[1] & object, lines: Awaited<ReturnType<CheckoutHarness["line"]>>[]) =>
  h.c.checkout.orders.createOrder(h.rc, h.input(lines, input), h.cart);

describe("createOrder", () => {
  it("places a bank-transfer order with the server's totals, snapshots and the account's email; it expires in 72 hours", async () => {
    const line = await h.line({ qty: 2, priceCents: 549_000 });
    const result = await place({ paymentMethod: "bank" }, [line]);

    const [order] = await h.orders();
    expect(result).toEqual({ orderNumber: order?.number, method: "bank", next: { type: "redirect", url: `/checkout/success?order=${order?.number}` } });
    expect(order?.number).toMatch(/^SL\d+$/);
    expect(order).toMatchObject({
      customerId: h.customerId, paymentMethod: "bank", paymentStatus: "pending", stage: "awaiting_payment",
      subtotalCents: 1_098_000, addonsCents: 0, shippingCents: 40_000, discountCents: 0, totalCents: 1_138_000,
      phone: "+94771234567", district: "Colombo", proofChannel: "whatsapp",
      termsVersion: CURRENT_TERMS.version, termsText: CURRENT_TERMS.text, neededBy: null,
    });
    expect(order?.expiresAt?.getTime()).toBe(h.c.ports.clock.now().getTime() + 72 * HOUR);
    expect(order?.contactEmail).toMatch(/@example\.test$/);
    const [item] = await h.items(order?.id ?? "");
    expect(item).toMatchObject({ productName: "Classic Photo Frame", sizeDims: "12 × 16 in", colourHex: "#1d1d1d", unitPriceCents: 549_000, qty: 2, personalisation: { names: "Nimali & Kasun" } });
  });

  it("starts a card payment on PayHere's hosted page and expires in 24 hours", async () => {
    const result = await place({ paymentMethod: "card" }, [await h.line()]);
    expect(result.next).toMatchObject({ type: "payhere", url: "https://sandbox.payhere.lk/pay/checkout", fields: { order_id: `${result.orderNumber}-1` } });
    const [order] = await h.orders();
    expect(order?.expiresAt?.getTime()).toBe(h.c.ports.clock.now().getTime() + 24 * HOUR);
  });

  it("attaches photos in slot order and moves them from the cart to the order", async () => {
    const { product, size, colour } = await h.product({ photoSlots: 3 });
    const ids = [await h.photo(), await h.photo(), await h.photo()];
    await place({}, [{ productId: product.id, sizeId: size.id, colourId: colour.id, qty: 1, photoUploadIds: [ids[2] ?? "", ids[0] ?? "", ids[1] ?? ""], personalisation: { names: "A & B" } }]);

    const [order] = await h.orders();
    const [item] = await h.items(order?.id ?? "");
    expect((await h.photos(item?.id ?? "")).map((p) => [p.slot, p.uploadId])).toEqual([[1, ids[2]], [2, ids[0]], [3, ids[1]]]);
    for (const id of ids) expect(await h.upload(id)).toMatchObject({ ownerType: "order", ownerRef: order?.id });
  });

  it("charges the chosen frame type's price at that size and keeps its name on the order line", async () => {
    const line = await h.line({ priceCents: 549_000 });
    const id = h.c.ports.random.uuid();
    const now = h.c.ports.clock.now();
    await testDb.db.insert(frameTypes).values({ id, name: "Glass", description: "", active: true, sort: 0, createdAt: now, updatedAt: now });
    await testDb.db.insert(frameTypePrices).values({ frameTypeId: id, sizeId: line.sizeId, priceCents: 120_000 });
    await testDb.db.insert(productFrameTypes).values({ productId: line.productId, frameTypeId: id });
    await place({}, [{ ...line, frameTypeId: id }]);

    const [order] = await h.orders();
    const [item] = await h.items(order?.id ?? "");
    expect(item).toMatchObject({ frameTypeName: "Glass", unitPriceCents: 669_000 });
    expect(order?.subtotalCents).toBe(669_000);
  });

  it("stores add-ons as snapshots and includes them in the total", async () => {
    await h.addOn("giftwrap", 50_000);
    await place({ addOnCodes: ["giftwrap"], giftMessage: "Happy birthday!" }, [await h.line()]);
    const [order] = await h.orders();
    expect(order).toMatchObject({ addonsCents: 50_000, totalCents: 549_000 + 50_000 + 40_000, giftMessage: "Happy birthday!" });
    expect(await h.addOnRows(order?.id ?? "")).toEqual([expect.objectContaining({ nameSnapshot: "Extra giftwrap", priceCents: 50_000 })]);
  });

  it("stores a live discount as a discount line so the totals add up", async () => {
    const { product, size, colour } = await h.product({ priceCents: 500_000, discountPct: 10 });
    await place({}, [{ productId: product.id, sizeId: size.id, colourId: colour.id, qty: 1, photoUploadIds: [await h.photo()], personalisation: { names: "A" } }]);
    const [order] = await h.orders();
    expect(order).toMatchObject({ subtotalCents: 500_000, discountCents: 50_000, totalCents: 450_000 + 40_000 });
  });

  it("orders wall art with no photos", async () => {
    const { product, size, colour } = await h.product({ kind: "wall_art", photoSlots: 0, textFields: [] });
    await place({}, [{ productId: product.id, sizeId: size.id, colourId: colour.id, qty: 1, photoUploadIds: [], personalisation: {} }]);
    expect(await h.orders()).toHaveLength(1);
  });

  it("writes the order event, an audit row and one order.received outbox message", async () => {
    await place({}, [await h.line()]);
    const [order] = await h.orders();
    expect(await h.events()).toEqual([expect.objectContaining({ orderId: order?.id, type: "order.created", actorType: "customer", actorId: h.customerId })]);
    expect(await h.audit("order.created")).toEqual([expect.objectContaining({ entityId: order?.id, actorType: "customer", ip: "203.0.113.10" })]);
    expect(await h.outbox("order.received")).toEqual([
      expect.objectContaining({ payload: { orderId: order?.id, number: order?.number, method: "bank" }, dedupeKey: `order.received:${order?.id}` }),
    ]);
  });

  it("records the needed-by date, occasion and normalised phone", async () => {
    await place({ neededBy: "2026-02-14", occasion: "Anniversary", phone: "+94 77 765 4321" }, [await h.line()]);
    const [order] = await h.orders();
    expect(order).toMatchObject({ neededBy: "2026-02-14", occasion: "Anniversary", phone: "+94777654321" });
  });

  it("saves the address to the account when asked, without failing the order if it can't", async () => {
    await place({ saveAddress: true }, [await h.line()]);
    const addresses = await h.c.customers.addresses.listAddresses(h.rc);
    expect(addresses.map((a) => a.line1)).toContain("45/2, Temple Road");
    for (let i = 0; i < 6; i++) await place({ saveAddress: true, phone: `077 000 00${10 + i}` }, [await h.line()]).catch(() => undefined);
    expect(h.c.ports.log.entries.some((e) => e.event === "checkout.address_not_saved")).toBe(true);
  });

  it("refuses visitors, unverified customers and staff before doing any work", async () => {
    const input = h.input([await h.line()]);
    await expect(h.c.checkout.orders.createOrder(testRequestContext(), input, h.cart)).rejects.toBeInstanceOf(UnauthorizedError);
    const unverified = testRequestContext({ type: "customer", id: h.customerId as CustomerId, verified: false });
    await expect(h.c.checkout.orders.createOrder(unverified, input, h.cart)).rejects.toBeInstanceOf(ForbiddenError);
    const staff = testRequestContext({ type: "admin", id: h.customerId as never, role: "owner" });
    await expect(h.c.checkout.orders.createOrder(staff, input, h.cart)).rejects.toBeInstanceOf(UnauthorizedError);
    expect(await h.orders()).toHaveLength(0);
  });
});
