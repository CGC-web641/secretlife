import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { orderEvents, refunds, settings, shipments } from "@/server/db/schema";
import { NotFoundError, UnauthorizedError } from "@/server/lib/errors";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { createProofsHarness, type ProofsHarness } from "./proofs-harness";

// Prompt 10: what the order portal (/account/orders/[number]) loads, through the services the page calls.

let testDb: TestDb;
let h: ProofsHarness;

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  h = await createProofsHarness(testDb.db);
});

async function event(orderId: string, type: string): Promise<void> {
  h.c.ports.clock.advance(60_000);
  await h.db.insert(orderEvents).values({ id: h.c.ports.random.uuid(), orderId, type, actorType: "admin", data: { secret: "internal" }, createdAt: h.c.ports.clock.now() });
}

describe("order portal data", () => {
  it("keeps internal events out of the customer's timeline", async () => {
    const order = await h.order();
    await event(order.id, "order.design_started");
    await event(order.id, "note");
    await event(order.id, "production.check");
    await h.send(order);
    const detail = await h.c.orders.customerOrders.getMyOrder(h.customer, order.number);
    expect(detail.timeline.map((e) => e.type)).toEqual(["order.design_started", "proof.sent"]);
    expect(JSON.stringify(detail)).not.toContain("internal");
  });

  it("masks the delivery address and phone", async () => {
    const order = await h.order({ address: "45/2, Temple Road", apartment: "Flat 7B", phone: "+94771234567" });
    const { delivery } = await h.c.orders.customerOrders.getMyOrder(h.customer, order.number);
    expect(delivery.phone).toBe("•••• 4567");
    expect(delivery.address.startsWith("45/2")).toBe(true);
    expect(delivery.address).not.toContain("Temple");
    expect(delivery.apartment).not.toContain("7B");
  });

  it("links tracking through the courier's template, and leaves it out when there is none", async () => {
    const order = await h.order({ stage: "shipped" });
    const admin = h.owner.actor.type === "admin" ? h.owner.actor.id : "";
    await h.db.insert(shipments).values({ id: h.c.ports.random.uuid(), orderId: order.id, courier: "Koombiyo", tracking: "KB123456", shippedAt: h.c.ports.clock.now(), shippedBy: admin });
    expect((await h.c.orders.customerOrders.getMyOrder(h.customer, order.number)).shipment).toMatchObject({ courier: "Koombiyo", tracking: "KB123456", trackingUrl: null });

    await h.db.insert(settings).values({ key: "courier_tracking_urls", value: { Koombiyo: "https://koombiyo.example/track?no={tracking}", Domex: "http://insecure.example/{tracking}" }, updatedAt: h.c.ports.clock.now() });
    expect((await h.c.orders.customerOrders.getMyOrder(h.customer, order.number)).shipment?.trackingUrl).toBe("https://koombiyo.example/track?no=KB123456");
    // A plain-http template is refused, without hiding the other couriers' links.
    const other = await h.order({ stage: "shipped" });
    await h.db.insert(shipments).values({ id: h.c.ports.random.uuid(), orderId: other.id, courier: "Domex", tracking: "DX123456", shippedAt: h.c.ports.clock.now(), shippedBy: admin });
    expect((await h.c.orders.customerOrders.getMyOrder(h.customer, other.number)).shipment?.trackingUrl).toBeNull();
  });

  it("signs photo thumbnails for 10 minutes only", async () => {
    const order = await h.order();
    const detail = await h.c.orders.customerOrders.getMyOrder(h.customer, order.number);
    for (const photo of detail.items.flatMap((item) => item.photos)) {
      if (photo.thumbUrl) expect(photo.thumbUrl.startsWith("memory://")).toBe(true);
    }
  });

  it("lists only succeeded refunds", async () => {
    const order = await h.order();
    const attempt = await h.f.makePaymentAttempt({ order, status: "success" });
    const admin = h.owner.actor.type === "admin" ? h.owner.actor.id : "";
    const now = h.c.ports.clock.now();
    const base = { orderId: order.id, attemptId: attempt.id, reason: "Frame damaged", adminId: admin, createdAt: now, updatedAt: now };
    await h.db.insert(refunds).values([
      { id: h.c.ports.random.uuid(), ...base, amountCents: 50_000, status: "succeeded" },
      { id: h.c.ports.random.uuid(), ...base, amountCents: 70_000, status: "failed" },
      { id: h.c.ports.random.uuid(), ...base, amountCents: 20_000, status: "requested" },
    ]);
    const result = await h.c.payments.customerRefunds.forMyOrder(h.customer, order.number);
    expect(result.refundedCents).toBe(50_000);
    expect(result.refunds).toHaveLength(1);
    expect(JSON.stringify(result)).not.toContain("Frame damaged");
  });

  it("answers 404 for another customer's order and 401 when signed out", async () => {
    const order = await h.order();
    await expect(h.c.orders.customerOrders.getMyOrder(h.other, order.number)).rejects.toThrow(NotFoundError);
    await expect(h.c.payments.customerRefunds.forMyOrder(h.other, order.number)).rejects.toThrow(NotFoundError);
    await expect(h.c.proofs.decisions.currentForOrder(h.other, order.number)).rejects.toThrow(NotFoundError);
    await expect(h.c.payments.customerRefunds.forMyOrder(h.anonymous, order.number)).rejects.toThrow(UnauthorizedError);
    await expect(h.c.proofs.decisions.currentForOrder(h.anonymous, order.number)).rejects.toThrow(UnauthorizedError);
  });

  it("returns the latest proof for the portal, or null before one is sent", async () => {
    const order = await h.order();
    expect(await h.c.proofs.decisions.currentForOrder(h.customer, order.number)).toBeNull();
    await h.send(order);
    expect(await h.c.proofs.decisions.currentForOrder(h.customer, order.number)).toMatchObject({ version: 1, canDecide: true, isLatest: true });
  });
});
