import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FakeClock } from "@/server/adapters/clock";
import { SeededRandom } from "@/server/adapters/random";
import { customerAddresses, orderItems, productColours, productSizes } from "@/server/db/schema";
import { createFactories, type Factories } from "@/tests/setup/factories";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";

describe("test factories", () => {
  let testDb: TestDb;
  let f: Factories;

  beforeAll(async () => {
    testDb = await createTestDb();
  });

  beforeEach(async () => {
    await testDb.reset();
    f = createFactories({ db: testDb.db, random: new SeededRandom(1), clock: new FakeClock("2026-12-10T00:00:00Z") });
  });

  afterAll(async () => {
    await testDb.close();
  });

  it("makes an active staff member, with overrides applied", async () => {
    expect((await f.makeAdmin()).status).toBe("active");
    expect((await f.makeAdmin({ role: "owner" })).role).toBe("owner");
  });

  it("makes a verified customer with one default address by default", async () => {
    const customer = await f.makeCustomer();
    const addresses = await testDb.db.select().from(customerAddresses).where(eq(customerAddresses.customerId, customer.id));

    expect(customer.emailVerifiedAt).not.toBeNull();
    expect(addresses).toHaveLength(1);
    expect(addresses[0]?.isDefault).toBe(true);
  });

  it("makes an unverified customer with several addresses, one of them default", async () => {
    const customer = await f.makeCustomer({ verified: false, addresses: 3, fullName: "Nethmi Perera" });
    const addresses = await testDb.db.select().from(customerAddresses).where(eq(customerAddresses.customerId, customer.id));

    expect(customer.emailVerifiedAt).toBeNull();
    expect(customer.fullName).toBe("Nethmi Perera");
    expect(addresses.filter((a) => a.isDefault)).toHaveLength(1);
    expect(addresses).toHaveLength(3);
  });

  it("makes an OTP that expires in 10 minutes", async () => {
    const otp = await f.makeOtp({ purpose: "reset_password" });
    expect(otp.purpose).toBe("reset_password");
    expect(otp.expiresAt.toISOString()).toBe("2026-12-10T00:10:00.000Z");
  });

  it("makes a category and an upload", async () => {
    expect((await f.makeCategory({ type: "collection" })).type).toBe("collection");
    expect((await f.makeUpload({ purpose: "slip" })).purpose).toBe("slip");
  });

  it("makes a product with a priced size and a colour", async () => {
    const { product } = await f.makeProduct({ priceCents: 349_000, status: "draft" });
    const sizes = await testDb.db.select().from(productSizes).where(eq(productSizes.productId, product.id));
    const colours = await testDb.db.select().from(productColours).where(eq(productColours.productId, product.id));

    expect(product.status).toBe("draft");
    expect(sizes.map((s) => s.priceCents)).toEqual([349_000]);
    expect(colours).toHaveLength(1);
  });

  it("makes an order for a new customer, with items and an SL number", async () => {
    const order = await f.makeOrder({ items: 2, stage: "designing" });
    const items = await testDb.db.select().from(orderItems).where(eq(orderItems.orderId, order.id));

    expect(order.number).toMatch(/^SL\d+$/);
    expect(order.stage).toBe("designing");
    expect(items).toHaveLength(2);
    expect(order.totalCents).toBe(order.subtotalCents + order.shippingCents);
  });

  it("makes an order for a given customer, method and payment status", async () => {
    const customer = await f.makeCustomer();
    const order = await f.makeOrder({ customer, method: "bank", paymentStatus: "pending", stage: "cancelled" });

    expect(order.customerId).toBe(customer.id);
    expect(order.paymentMethod).toBe("bank");
    expect(order.cancelledReason).not.toBeNull();
  });

  it("makes a payment attempt whose PayHere id and amount follow the order", async () => {
    const attempt = await f.makePaymentAttempt({ attemptNo: 2 });
    expect(attempt.payhereOrderId).toMatch(/^SL\d+-2$/);
    expect(attempt.amountStr).toMatch(/^\d+\.\d{2}$/);
  });

  it("makes a pending proof for an order in proof_sent", async () => {
    const proof = await f.makeProof({ version: 3 });
    expect(proof.version).toBe(3);
    expect(proof.decision).toBe("pending");
  });
});
