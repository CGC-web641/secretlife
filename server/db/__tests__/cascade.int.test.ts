import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FakeClock } from "@/server/adapters/clock";
import { SeededRandom } from "@/server/adapters/random";
import {
  addOns,
  adminSessions,
  adminUsers,
  customerAddresses,
  customers,
  customerSessions,
  emailOtps,
  orderAddOns,
  orderEvents,
  orderItemPhotos,
  orderItems,
  orders,
  productionChecks,
  products,
} from "@/server/db/schema";
import { createFactories, type Factories } from "@/tests/setup/factories";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";

const NOW = new Date("2026-12-10T00:00:00Z");
const LATER = new Date("2027-01-10T00:00:00Z");

describe("delete behaviour", () => {
  let testDb: TestDb;
  let f: Factories;
  let random: SeededRandom;
  const db = () => testDb.db;

  beforeAll(async () => {
    testDb = await createTestDb();
  });

  beforeEach(async () => {
    await testDb.reset();
    random = new SeededRandom(5);
    f = createFactories({ db: testDb.db, random, clock: new FakeClock(NOW) });
  });

  afterAll(async () => {
    await testDb.close();
  });

  /** An order with an item, a photo, an event, an add-on and a production check. */
  async function fullOrder(): Promise<{ orderId: string; customerId: string }> {
    const order = await f.makeOrder({ stage: "production" });
    const [item] = await db().select().from(orderItems).where(eq(orderItems.orderId, order.id));
    if (!item) throw new Error("order has no item");
    const staff = await f.makeAdmin();
    const [addOn] = await db()
      .insert(addOns)
      .values({ id: random.uuid(), code: "gift_wrap", name: "Gift wrap", description: "Ribbon", priceCents: 45_000, createdAt: NOW, updatedAt: NOW })
      .returning();
    if (!addOn) throw new Error("no add-on");
    await db().insert(orderItemPhotos).values({ id: random.uuid(), orderItemId: item.id, slot: 1, uploadId: (await f.makeUpload()).id });
    await db().insert(orderEvents).values({ id: random.uuid(), orderId: order.id, type: "order.placed", actorType: "customer", createdAt: NOW });
    await db().insert(orderAddOns).values({ id: random.uuid(), orderId: order.id, addOnId: addOn.id, nameSnapshot: "Gift wrap", priceCents: 45_000 });
    await db().insert(productionChecks).values({ id: random.uuid(), orderId: order.id, step: "printed", doneBy: staff.id, doneAt: NOW });
    return { orderId: order.id, customerId: order.customerId };
  }

  it("deleting an order removes its items, photos, events, add-ons and checks", async () => {
    const { orderId } = await fullOrder();

    await db().delete(orders).where(eq(orders.id, orderId));

    for (const table of [orderItems, orderItemPhotos, orderEvents, orderAddOns, productionChecks]) {
      expect(await db().$count(table)).toBe(0);
    }
  });

  it("refuses to delete a product that order items still point at", async () => {
    await fullOrder();
    await expect(db().delete(products)).rejects.toMatchObject({
      cause: { message: expect.stringContaining("order_items_product_id_products_id_fk") as unknown },
    });
  });

  it("deleting a staff member removes their sessions", async () => {
    const staff = await f.makeAdmin();
    await db().insert(adminSessions).values({
      id: random.uuid(), idHash: "a".repeat(64), userId: staff.id, createdAt: NOW, lastSeenAt: NOW, expiresAt: LATER,
    });

    await db().delete(adminUsers).where(eq(adminUsers.id, staff.id));

    expect(await db().$count(adminSessions)).toBe(0);
  });

  it("deleting a customer without orders removes their addresses, sessions and OTPs", async () => {
    const customer = await f.makeCustomer({ addresses: 2 });
    await db().insert(customerSessions).values({
      id: random.uuid(), idHash: "b".repeat(64), customerId: customer.id, createdAt: NOW, lastSeenAt: NOW, expiresAt: LATER,
    });
    await f.makeOtp({ email: customer.email, customerId: customer.id });

    await db().delete(customers).where(eq(customers.id, customer.id));

    for (const table of [customerAddresses, customerSessions, emailOtps]) {
      expect(await db().$count(table)).toBe(0);
    }
  });

  it("refuses to delete a customer who has orders (accounts are anonymised instead)", async () => {
    const { customerId } = await fullOrder();
    await expect(db().delete(customers).where(eq(customers.id, customerId))).rejects.toMatchObject({
      cause: { message: expect.stringContaining("orders_customer_id_customers_id_fk") as unknown },
    });
  });
});
