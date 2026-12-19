import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ConflictError, ValidationError } from "@/server/lib/errors";
import { settings } from "@/server/db/schema";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { createOrdersHarness, type OrdersHarness } from "./orders-harness";

let testDb: TestDb;
let h: OrdersHarness;
const DAY = 24 * 60 * 60_000;

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  h = await createOrdersHarness(testDb.db);
});

const ship = (orderId: string, overrides: Record<string, unknown> = {}) =>
  h.c.orders.shipping.ship(h.designer, { orderId, courier: "Koombiyo", tracking: "KB55120934", notifyCustomer: true, ...overrides });

describe("ship", () => {
  it("is blocked until all four production steps are done", async () => {
    const order = await h.order({ stage: "production" });
    await h.tick(order.id, ["printed", "framed", "quality_checked"]);
    await expect(ship(order.id)).rejects.toThrow(ValidationError);
    expect((await h.orderRow(order.id)).stage).toBe("production");
    await h.tick(order.id, ["packed"]);
    await expect(ship(order.id)).resolves.toMatchObject({ stage: "shipped" });
  });

  it("refuses a courier that isn't in the settings list", async () => {
    const order = await h.order({ stage: "production" });
    await h.tick(order.id);
    await expect(ship(order.id, { courier: "Bob's Bikes" })).rejects.toMatchObject({ fieldErrors: { courier: expect.any(Array) } });
    await testDb.db.insert(settings).values({ key: "couriers", value: ["Bob's Bikes"], updatedAt: h.c.ports.clock.now() });
    await expect(ship(order.id, { courier: "Bob's Bikes" })).resolves.toMatchObject({ stage: "shipped" });
  });

  it.each(["KB-1", "kb 55120934", "KB55120934!", "A".repeat(31)])("refuses the tracking number %j", async (tracking) => {
    const order = await h.order({ stage: "production" });
    await h.tick(order.id);
    await expect(ship(order.id, { tracking })).rejects.toThrow(ValidationError);
  });

  it("upper-cases a lower-case waybill before checking it", async () => {
    const order = await h.order({ stage: "production" });
    await h.tick(order.id);
    await ship(order.id, { tracking: "kb55120934" });
    expect((await h.shipments(order.id))[0]?.tracking).toBe("KB55120934");
  });

  it("creates the shipment, queues order.shipped and schedules the photos for deletion after the retention period", async () => {
    const order = await h.order({ stage: "production" });
    const [photo] = await h.photos(order, 1);
    await h.tick(order.id);
    await ship(order.id);
    const now = h.c.ports.clock.now();
    expect(await h.shipments(order.id)).toEqual([expect.objectContaining({ courier: "Koombiyo", tracking: "KB55120934", shippedAt: now })]);
    expect(await h.outbox("order.shipped")).toHaveLength(1);
    expect((await h.upload(photo ?? "")).deleteAfter).toEqual(new Date(now.getTime() + 15 * DAY));
    expect((await h.events(order.id)).at(-1)).toMatchObject({ type: "order.shipped", data: { courier: "Koombiyo", tracking: "KB55120934", notifyCustomer: true } });
  });

  it.each([[10, 10], [90, 15]])("with %i days in settings, deletes the photos after %i (never later than the privacy notice says)", async (value, days) => {
    await testDb.db.insert(settings).values({ key: "retention_days_photos", value, updatedAt: h.c.ports.clock.now() });
    const order = await h.order({ stage: "production" });
    const [photo] = await h.photos(order, 1);
    await h.tick(order.id);
    await ship(order.id);
    expect((await h.upload(photo ?? "")).deleteAfter).toEqual(new Date(h.c.ports.clock.now().getTime() + days * DAY));
  });

  it("queues no message when the customer isn't to be notified", async () => {
    const order = await h.order({ stage: "production" });
    await h.tick(order.id);
    await ship(order.id, { notifyCustomer: false });
    expect(await h.outbox("order.shipped")).toEqual([]);
    expect((await h.orderRow(order.id)).stage).toBe("shipped");
  });

  it("answers 409 to a second ship", async () => {
    const order = await h.order({ stage: "production" });
    await h.tick(order.id);
    await ship(order.id);
    await expect(ship(order.id, { tracking: "KB99999999" })).rejects.toThrow(ConflictError);
    expect(await h.shipments(order.id)).toHaveLength(1);
  });

  it("answers 409 for an order that isn't in production", async () => {
    const order = await h.order({ stage: "designing" });
    await h.tick(order.id);
    await expect(ship(order.id)).rejects.toThrow(ConflictError);
    expect(await h.shipments(order.id)).toEqual([]);
  });
});
