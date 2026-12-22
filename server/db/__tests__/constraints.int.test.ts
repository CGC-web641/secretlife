import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FakeClock } from "@/server/adapters/clock";
import { SeededRandom } from "@/server/adapters/random";
import {
  addOns,
  consents,
  customerAddresses,
  emailOtps,
  frameColours,
  orderEvents,
  orderItemPhotos,
  orderItems,
  orders,
  paymentEvents,
  productionChecks,
  products,
  productSizes,
  proofs,
} from "@/server/db/schema";
import { createFactories, type Factories } from "@/tests/setup/factories";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";

const NOW = new Date("2026-12-10T00:00:00Z");

/** The database (not the app) rejects the write, naming the constraint or column that fired. */
async function expectRejected(work: PromiseLike<unknown>, name: string): Promise<void> {
  await expect(work).rejects.toMatchObject({ cause: { message: expect.stringContaining(name) as unknown } });
}

describe("database constraints", () => {
  let testDb: TestDb;
  let f: Factories;
  let random: SeededRandom;
  const db = () => testDb.db;

  beforeAll(async () => {
    testDb = await createTestDb();
  });

  beforeEach(async () => {
    await testDb.reset();
    random = new SeededRandom(7);
    f = createFactories({ db: testDb.db, random, clock: new FakeClock(NOW) });
  });

  afterAll(async () => {
    await testDb.close();
  });

  describe("catalogue", () => {
    it.each(["Bad Slug", "-leading", "double--dash", "trailing-"])("rejects the slug %j", async (slug) => {
      await expectRejected(f.makeCategory({ slug }), "categories_slug_format");
      await expectRejected(f.makeProduct({ slug }), "products_slug_format");
    });

    it("rejects wall art with photo slots", async () => {
      await expectRejected(f.makeProduct({ kind: "wall_art", photoSlots: 1 }), "products_photo_slots_by_kind");
      await expectRejected(f.makeProduct({ kind: "wall_art", photoSlots: 0, stockQuantity: -1 }), "products_stock_quantity_non_negative");
      await expectRejected(f.makeProduct({ kind: "personalised", stockQuantity: 5 }), "products_stock_wall_art_only");
      await expectRejected(f.makeProduct({ kind: "personalised", soldOut: true }), "products_stock_wall_art_only");
    });

    it("rejects a personalised product with no photo slots, or more than 12", async () => {
      await expectRejected(f.makeProduct({ kind: "personalised", photoSlots: 0 }), "products_photo_slots_by_kind");
      await expectRejected(f.makeProduct({ kind: "personalised", photoSlots: 13 }), "products_photo_slots_by_kind");
    });

    it.each([0, 95])("rejects a %i%% discount", async (discountPct) => {
      await expectRejected(f.makeProduct({ discountPct }), "products_discount_range");
    });

    it("rejects a discount end date without a discount", async () => {
      await expectRejected(f.makeProduct({ discountEndsAt: NOW }), "products_discount_end_needs_discount");
    });

    it("rejects negative or zero prices", async () => {
      const { product, size } = await f.makeProduct();
      await expectRejected(
        db().update(productSizes).set({ priceCents: 0 }).where(eq(productSizes.productId, product.id)),
        "product_sizes_price_positive",
      );
      await expectRejected(f.makeProduct({ priceCents: -1 }), "frame_sizes_base_price_positive");
      await expectRejected(
        db().insert(addOns).values({ id: random.uuid(), code: "gift_wrap", name: "Gift wrap", description: "x", priceCents: -1, createdAt: NOW, updatedAt: NOW }),
        "add_ons_price_non_negative",
      );
      expect(size.basePriceCents).toBeGreaterThan(0);
    });

    it("rejects a colour hex that isn't #rrggbb", async () => {
      const { colour } = await f.makeProduct();
      await expectRejected(db().update(frameColours).set({ hex: "red" }).where(eq(frameColours.id, colour.id)), "frame_colours_hex_format");
    });

    it("rejects a product whose included list isn't an array", async () => {
      const { product } = await f.makeProduct();
      await expectRejected(
        db().update(products).set({ included: sql`'{}'::jsonb` }).where(eq(products.id, product.id)),
        "products_included_is_array",
      );
    });
  });

  describe("customers", () => {
    it("rejects an upper-case email", async () => {
      await expectRejected(f.makeCustomer({ email: "Nethmi@Example.test" }), "customers_email_lower");
    });

    it("rejects the same email twice, whatever its case", async () => {
      await f.makeCustomer({ email: "nethmi@example.test" });
      await expectRejected(f.makeCustomer({ email: "nethmi@example.test" }), "customers_email_uq");
      await expectRejected(f.makeCustomer({ email: "NETHMI@example.test" }), "customers_email_lower");
    });

    it("rejects a second default address for one customer", async () => {
      const customer = await f.makeCustomer();
      await expectRejected(
        db().insert(customerAddresses).values({
          id: random.uuid(), customerId: customer.id, label: "Work", recipientName: "Nethmi Perera",
          line1: "8, Galle Road", city: "Colombo", district: "Colombo", isDefault: true, createdAt: NOW, updatedAt: NOW,
        }),
        "customer_addresses_one_default_uq",
      );
    });

    it.each(["1025", "102500", "ABCDE"])("rejects the postal code %j", async (postalCode) => {
      const customer = await f.makeCustomer({ addresses: 0 });
      await expectRejected(
        db().insert(customerAddresses).values({
          id: random.uuid(), customerId: customer.id, label: "Home", recipientName: "Nethmi Perera",
          line1: "8, Galle Road", city: "Colombo", district: "Colombo", postalCode, createdAt: NOW, updatedAt: NOW,
        }),
        "customer_addresses_postal_code",
      );
    });

    it("rejects a district outside the 25", async () => {
      const customer = await f.makeCustomer();
      await expectRejected(
        db().update(customerAddresses).set({ district: sql`'Western'` }).where(eq(customerAddresses.customerId, customer.id)),
        "lk_district",
      );
    });

    it("rejects a deleted status without a deletion time", async () => {
      await expectRejected(f.makeCustomer({ status: "deleted" }), "customers_deleted_has_time");
    });

    it("rejects OTP attempts above max_attempts", async () => {
      const otp = await f.makeOtp();
      await expectRejected(db().update(emailOtps).set({ attempts: 6 }).where(eq(emailOtps.id, otp.id)), "email_otps_attempts_range");
    });

    it("rejects an OTP stored as anything but a 64-character hex digest", async () => {
      await expectRejected(f.makeOtp({ codeHash: "123456" }), "email_otps_code_hash_format");
    });
  });

  describe("orders", () => {
    it("rejects totals that don't add up, and a zero total", async () => {
      await expectRejected(f.makeOrder({ totalCents: 1 }), "orders_total_adds_up");
      await expectRejected(
        f.makeOrder({ subtotalCents: 0, shippingCents: 0, addonsCents: 0, totalCents: 0 }),
        "orders_total_positive",
      );
    });

    it("rejects a currency other than LKR", async () => {
      await expectRejected(f.makeOrder({ currency: "USD" }), "orders_currency_lkr");
    });

    it("rejects an order without a customer", async () => {
      const order = await f.makeOrder();
      await expectRejected(db().update(orders).set({ customerId: sql`null` }).where(eq(orders.id, order.id)), "customer_id");
    });

    it.each(["0771234567", "+94 77 123 4567", "+94112345678", "+9477123456"])("rejects the phone %j", async (phone) => {
      await expectRejected(f.makeOrder({ phone }), "orders_phone_e164");
    });

    it("rejects a duplicate idempotency key", async () => {
      const order = await f.makeOrder();
      await expectRejected(f.makeOrder({ idempotencyKey: order.idempotencyKey }), "orders_idempotency_key_uq");
    });

    it("rejects a cancelled order with no reason", async () => {
      await expectRejected(f.makeOrder({ stage: "cancelled", cancelledReason: null }), "orders_cancelled_has_reason");
    });

    it.each([0, 11])("rejects an item quantity of %i", async (qty) => {
      const order = await f.makeOrder();
      await expectRejected(db().update(orderItems).set({ qty }).where(eq(orderItems.orderId, order.id)), "order_items_qty_range");
    });

    it("rejects two photos in the same slot of an item", async () => {
      const order = await f.makeOrder();
      const [item] = await db().select().from(orderItems).where(eq(orderItems.orderId, order.id));
      if (!item) throw new Error("order has no item");
      const photo = async () =>
        db().insert(orderItemPhotos).values({ id: random.uuid(), orderItemId: item.id, slot: 1, uploadId: (await f.makeUpload()).id });
      await photo();
      await expectRejected(photo(), "order_item_photos_slot_uq");
    });

    it("rejects the same production step twice", async () => {
      const order = await f.makeOrder({ stage: "production" });
      const staff = await f.makeAdmin();
      const check = () => db().insert(productionChecks).values({ id: random.uuid(), orderId: order.id, step: "printed", doneBy: staff.id, doneAt: NOW });
      await check();
      await expectRejected(check(), "production_checks_order_step_uq");
    });

    it("never lets a timeline event be changed", async () => {
      const order = await f.makeOrder();
      await db().insert(orderEvents).values({ id: random.uuid(), orderId: order.id, type: "order.placed", actorType: "customer", createdAt: NOW });
      await expectRejected(db().update(orderEvents).set({ type: "order.edited" }), "order_events is append-only");
    });
  });

  describe("payments", () => {
    it("rejects a duplicate PayHere payment id", async () => {
      await f.makePaymentAttempt({ payherePaymentId: "320025078723" });
      await expectRejected(f.makePaymentAttempt({ payherePaymentId: "320025078723" }), "payment_attempts_payhere_payment_id_uq");
    });

    it("rejects the same notify event (payment id + status) twice", async () => {
      const event = () =>
        db().insert(paymentEvents).values({
          id: random.uuid(), receivedAt: NOW, payhereOrderId: "SL2052-1", payherePaymentId: "320025078723",
          statusCode: 2, sigValid: true, amountMatch: true, source: "notify", payloadRedacted: {},
        });
      await event();
      await expectRejected(event(), "payment_events_payment_status_uq");
    });

    it("rejects an amount string that isn't PayHere's 0000.00 format", async () => {
      await expectRejected(f.makePaymentAttempt({ amountStr: "4,190.00" }), "payment_attempts_amount_str_format");
    });
  });

  describe("proofs, uploads and consents", () => {
    it("rejects a duplicate proof version for an order", async () => {
      const proof = await f.makeProof();
      const [order] = await db().select().from(orders).where(eq(orders.id, proof.orderId));
      await expectRejected(f.makeProof({ ...(order ? { order } : {}), version: 1 }), "proofs_order_version_uq");
    });

    it("rejects a half-recorded proof decision", async () => {
      const proof = await f.makeProof();
      await expectRejected(db().update(proofs).set({ decision: "approved" }).where(eq(proofs.id, proof.id)), "proofs_decision_complete");
    });

    it("rejects a verified upload without its verified details", async () => {
      await expectRejected(f.makeUpload({ status: "verified", sha256: null }), "uploads_verified_complete");
    });

    it("keeps one active marketing consent per customer, and gallery consent per order", async () => {
      const order = await f.makeOrder();
      const grant = (values: Partial<typeof consents.$inferInsert>) =>
        db().insert(consents).values({
          id: random.uuid(), customerId: order.customerId, purpose: "marketing_email",
          version: "2026-12-01", wording: "Send me offers", grantedAt: NOW, createdAt: NOW, ...values,
        });
      await grant({});
      await expectRejected(grant({}), "consents_active_account_uq");
      await expectRejected(grant({ purpose: "gallery" }), "consents_scope_matches_purpose");
      await grant({ purpose: "gallery", orderId: order.id });
      await expectRejected(grant({ purpose: "gallery", orderId: order.id }), "consents_active_order_uq");
    });
  });
});
