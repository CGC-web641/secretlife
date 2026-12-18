import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { UnauthorizedError } from "@/server/lib/errors";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { colombo, createDashboardHarness, type DashboardHarness } from "./dashboard-harness";

// Prompt 13: designers see the studio widgets, never the money.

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
  await h.order({ stage: "designing", neededBy: "2026-12-20", createdAt: colombo("2026-12-12") });
});

const FINANCIAL = ["revenue", "paidOrders", "averageOrderCents", "salesByDay", "paymentMix", "conversion", "customers"] as const;

describe("overview by role", () => {
  it("gives the designer null financial fields and no product revenue", async () => {
    const result = await h.c.dashboard.overview.overview(h.designer, {});
    for (const field of FINANCIAL) expect(result[field], field).toBeNull();
    expect(result.topProducts.length).toBeGreaterThan(0);
    expect(result.topProducts.every((p) => p.revenueCents === null)).toBe(true);
    expect(result.pipeline.designing).toBe(1);
    expect(result.deadlines).toHaveLength(1);
  });

  it("gives the owner every field", async () => {
    const result = await h.c.dashboard.overview.overview(h.owner, {});
    for (const field of FINANCIAL) expect(result[field], field).not.toBeNull();
    expect(result.topProducts[0]?.revenueCents).toBe(549_000);
  });

  it("refuses anonymous callers (401) and customers", async () => {
    await expect(h.c.dashboard.overview.overview(h.anonymous, {})).rejects.toThrow(UnauthorizedError);
    const customer = { ...h.anonymous, actor: { type: "customer" as const, id: "c" as never, verified: true } };
    await expect(h.c.dashboard.overview.overview(customer, {})).rejects.toThrow();
    expect(h.c.ports.resultCache.keys).toHaveLength(0);
  });
});
