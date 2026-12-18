import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ValidationError } from "@/server/lib/errors";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { colombo, createDashboardHarness, type DashboardHarness } from "./dashboard-harness";

// Prompt 13: the overview's figures. "Now" is 16 Dec 2026, 11:30 in Colombo; the default range
// is the last 7 Colombo days (10–16 Dec) and the previous period 3–9 Dec.

const ORDER = 589_000; // one Rs 5,490 item + Rs 400 delivery (factory order)

let testDb: TestDb;
let h: DashboardHarness;

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  h = await createDashboardHarness(testDb.db);
});

const overview = (raw: unknown = {}) => h.c.dashboard.overview.overview(h.owner, raw);

describe("revenue", () => {
  it("counts paid and partially refunded orders, minus refunds that went through", async () => {
    await h.order({ createdAt: colombo("2026-12-14") });
    const partial = await h.order({ paymentStatus: "partially_refunded", createdAt: colombo("2026-12-15") });
    await h.refund(partial, 100_000);
    await h.refund(partial, 50_000, "failed"); // never reached the customer: not subtracted
    // None of these is revenue.
    await h.order({ stage: "awaiting_payment", paymentStatus: "pending", createdAt: colombo("2026-12-15") });
    await h.order({ stage: "cancelled", paymentStatus: "cancelled", createdAt: colombo("2026-12-15") });
    await h.order({ stage: "cancelled", paymentStatus: "expired", createdAt: colombo("2026-12-15") });
    await h.order({ stage: "cancelled", paymentStatus: "refunded", createdAt: colombo("2026-12-15") });
    await h.order({ paymentStatus: "charged_back", createdAt: colombo("2026-12-15") });
    const result = await overview();
    expect(result.revenue).toEqual({ current: 2 * ORDER - 100_000, previous: 0, changePct: null });
    expect(result.paidOrders).toMatchObject({ current: 2 });
    expect(result.averageOrderCents).toBe(Math.round((2 * ORDER - 100_000) / 2));
  });

  it("compares with the previous period of the same length", async () => {
    await h.order({ createdAt: colombo("2026-12-16", "09:00") });
    await h.order({ createdAt: colombo("2026-12-10", "00:05") });
    await h.order({ createdAt: colombo("2026-12-04") }); // previous period
    await h.order({ createdAt: colombo("2026-12-02") }); // before both: ignored
    const result = await overview();
    expect(result.period).toEqual({ range: "7d", from: "2026-12-10", to: "2026-12-16", previousFrom: "2026-12-03", previousTo: "2026-12-09", days: 7 });
    expect(result.revenue).toEqual({ current: 2 * ORDER, previous: ORDER, changePct: 100 });
    expect(result.paidOrders).toEqual({ current: 2, previous: 1, changePct: 100 });
  });

  it("reports a fall as a negative change, and supports month and custom ranges", async () => {
    await h.order({ createdAt: colombo("2026-11-20") });
    await h.order({ createdAt: colombo("2026-11-21") });
    await h.order({ createdAt: colombo("2026-11-25") });
    expect((await overview({ range: "custom", from: "2026-11-20", to: "2026-11-21" })).revenue).toMatchObject({ current: 2 * ORDER, previous: 0 });
    expect((await overview({ range: "custom", from: "2026-11-22", to: "2026-11-25" })).revenue).toEqual({ current: ORDER, previous: 2 * ORDER, changePct: -50 });
    expect((await overview({ range: "month" })).period).toMatchObject({ from: "2026-12-01", to: "2026-12-16", days: 16 });
  });

  it("rejects a reversed or over-long custom range", async () => {
    await expect(overview({ range: "custom", from: "2026-12-10", to: "2026-12-01" })).rejects.toThrow(ValidationError);
    await expect(overview({ range: "custom", from: "2024-01-01", to: "2026-12-01" })).rejects.toThrow(ValidationError);
    await expect(overview({ range: "custom" })).rejects.toThrow(ValidationError);
    await expect(overview({ range: "year" })).rejects.toThrow(ValidationError);
  });
});

describe("sales by day", () => {
  it("has one value per Colombo day, zeros filled in", async () => {
    await h.order({ createdAt: colombo("2026-12-12") });
    const days = (await overview()).salesByDay ?? [];
    expect(days.map((d) => d.date)).toEqual(["2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16"]);
    expect(days.map((d) => d.cents)).toEqual([0, 0, ORDER, 0, 0, 0, 0]);
  });

  it("puts an order at 23:45 Colombo on that Colombo day, not the UTC day", async () => {
    // 23:45 on 13 Dec in Colombo is 18:15 UTC on 13 Dec; 00:15 on 14 Dec in Colombo is still 13 Dec in UTC.
    await h.order({ createdAt: colombo("2026-12-13", "23:45") });
    await h.order({ createdAt: colombo("2026-12-14", "00:15") });
    const days = new Map(((await overview()).salesByDay ?? []).map((d) => [d.date, d.cents]));
    expect(days.get("2026-12-13")).toBe(ORDER);
    expect(days.get("2026-12-14")).toBe(ORDER);
  });

  it("starts the period at Colombo midnight", async () => {
    await h.order({ createdAt: colombo("2026-12-09", "23:59") }); // previous period
    await h.order({ createdAt: colombo("2026-12-10", "00:00") });
    expect((await overview()).revenue).toMatchObject({ current: ORDER, previous: ORDER });
  });

  it("nets refunds out of the day the order was placed", async () => {
    const order = await h.order({ paymentStatus: "partially_refunded", createdAt: colombo("2026-12-11") });
    await h.refund(order, 89_000);
    expect((await overview()).salesByDay?.find((d) => d.date === "2026-12-11")?.cents).toBe(500_000);
  });
});

describe("top products and payment mix", () => {
  it("ranks products by quantity sold in the period", async () => {
    const { product: mug } = await h.f.makeProduct({ name: "Mini frame" });
    const { product: canvas } = await h.f.makeProduct({ name: "Canvas" });
    const a = await h.order({ createdAt: colombo("2026-12-12") });
    const b = await h.order({ createdAt: colombo("2026-12-13") });
    await h.addItem(a, mug, 3);
    await h.addItem(b, mug, 2, 120_000);
    await h.addItem(b, canvas, 4);
    const unpaid = await h.order({ stage: "awaiting_payment", paymentStatus: "pending", createdAt: colombo("2026-12-13") });
    await h.addItem(unpaid, canvas, 9);
    const top = (await overview()).topProducts;
    expect(top.slice(0, 2)).toEqual([
      { productId: mug.id, name: "Mini frame", quantity: 5, revenueCents: 3 * 100_000 + 2 * 120_000 },
      { productId: canvas.id, name: "Canvas", quantity: 4, revenueCents: 400_000 },
    ]);
    expect(top).toHaveLength(4); // plus each order's own factory product (1 each), max 5
  });

  it("splits paid orders by method with shares adding up to 100", async () => {
    for (const method of ["card", "card", "bank"] as const) await h.order({ method, createdAt: colombo("2026-12-12") });
    const mix = (await overview()).paymentMix ?? [];
    expect(Object.fromEntries(mix.map((m) => [m.method, m.sharePct]))).toEqual({ card: 66.7, bank: 33.3 });
    expect(mix.reduce((a, m) => a + m.sharePct, 0)).toBeCloseTo(100, 5);
  });

  it("reports card conversion and expired orders", async () => {
    await h.order({ method: "card", createdAt: colombo("2026-12-12") });
    await h.order({ method: "card", stage: "awaiting_payment", paymentStatus: "pending", createdAt: colombo("2026-12-12") });
    await h.order({ method: "bank", stage: "cancelled", paymentStatus: "expired", createdAt: colombo("2026-12-12") });
    expect((await overview()).conversion).toEqual({ cardCreated: 2, cardPaid: 1, expired: 1 });
  });
});

describe("customers", () => {
  it("reports sign-ups, the verified rate and the repeat-customer share", async () => {
    await h.f.makeCustomer({ createdAt: colombo("2026-12-11"), emailVerifiedAt: colombo("2026-12-11") });
    await h.f.makeCustomer({ createdAt: colombo("2026-12-12"), emailVerifiedAt: null });
    const repeat = await h.f.makeCustomer({ createdAt: colombo("2026-11-01") });
    await h.f.makeOrder({ customer: repeat, createdAt: colombo("2026-11-02") });
    await h.f.makeOrder({ customer: repeat, createdAt: colombo("2026-12-12") });
    await h.order({ createdAt: colombo("2026-12-12") }); // the harness customer: one paid order
    const { customers } = await overview();
    expect(customers).toEqual({ signups: 2, verifiedRatePct: 50, repeatSharePct: 50 });
  });
});

describe("studio widgets", () => {
  it("lists studio orders needed within 14 days (late ones first), with days left", async () => {
    await h.order({ stage: "designing", neededBy: "2026-12-20", occasion: "Birthday" });
    await h.order({ stage: "new", neededBy: "2026-12-14" }); // late
    await h.order({ stage: "production", neededBy: "2026-12-30" }); // 14 days: included
    await h.order({ stage: "proof_sent", neededBy: "2026-12-31" }); // 15 days: not yet
    await h.order({ stage: "shipped", neededBy: "2026-12-18" });
    await h.order({ stage: "cancelled", paymentStatus: "refunded", neededBy: "2026-12-18" });
    await h.order({ stage: "awaiting_payment", paymentStatus: "pending", neededBy: "2026-12-18" });
    await h.order({ stage: "new", neededBy: null });
    const { deadlines } = await overview();
    expect(deadlines.map((d) => [d.neededBy, d.stage, d.daysLeft])).toEqual([
      ["2026-12-14", "new", -2],
      ["2026-12-20", "designing", 4],
      ["2026-12-30", "production", 14],
    ]);
    expect(deadlines[1]).toMatchObject({ occasion: "Birthday", customerName: expect.any(String) });
  });

  it("counts every stage and the orders shipped in the period", async () => {
    await h.order({ stage: "new" });
    await h.order({ stage: "new" });
    await h.order({ stage: "proof_sent" });
    const result = await overview();
    expect(result.pipeline).toMatchObject({ new: 2, designing: 0, proof_sent: 1, production: 0, shipped: 0 });
    expect(result.shippedThisPeriod).toBe(0);
  });

  it("shows the newest uploads of orders waiting for design, with signed thumbnails", async () => {
    const waiting = await h.order({ stage: "new" });
    await h.addPhoto(waiting, 1);
    await h.addPhoto(waiting, 2);
    const done = await h.order({ stage: "production" });
    await h.addPhoto(done, 1);
    const uploads = (await overview()).latestUploads;
    expect(uploads.map((u) => [u.number, u.slot])).toEqual([[waiting.number, 1], [waiting.number, 2]]);
    expect(uploads[0]?.thumbUrl).toEqual(expect.stringContaining("thumb"));
  });
});

describe("caching", () => {
  it("caches per role and period under the dashboard tag", async () => {
    await overview();
    await h.c.dashboard.overview.overview(h.designer, { range: "30d" });
    expect(h.c.ports.resultCache.keys).toEqual([
      ["dashboard", "v1", "owner", "7d", "2026-12-10", "2026-12-16"],
      ["dashboard", "v1", "designer", "30d", "2026-11-17", "2026-12-16"],
    ]);
  });
});
