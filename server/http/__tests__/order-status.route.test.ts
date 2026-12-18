import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { CUSTOMER_SESSION_COOKIE } from "@/server/http/customer-cookie";
import { createCustomerHarness, type CustomerHarness } from "@/server/modules/customers/__tests__/customer-harness";
import type { TestContainer } from "@/tests/setup/test-container";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";

let testDb: TestDb;
let store: CustomerHarness;
let current: TestContainer;

// Boundary: swap the per-request container for one wired with fakes and PGlite.
vi.mock("@/server/container", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/container")>()),
  createRequestContainer: () => current,
}));

const route = await import("@/app/api/account/orders/[number]/status/route");

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  store = createCustomerHarness(testDb.db);
  current = store.c;
});

async function signedInWithOrder() {
  const customer = await store.customer();
  const order = await store.f.makeOrder({ customer: await store.row(customer), stage: "awaiting_payment", paymentStatus: "pending" });
  const cookie = `${CUSTOMER_SESSION_COOKIE}=${await store.signIn(customer)}`;
  return { order, cookie };
}

const get = (number: string, cookie?: string) =>
  route.GET(new Request(`http://localhost:3000/api/account/orders/${number}/status`, { headers: cookie ? { cookie, "cf-connecting-ip": "203.0.113.9" } : {} }), { params: Promise.resolve({ number }) });

describe("GET /api/account/orders/[number]/status", () => {
  it("returns the payment status and stage to the owner, never cached", async () => {
    const { order, cookie } = await signedInWithOrder();
    const response = await get(order.number, cookie);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ data: { paymentStatus: "pending", stage: "awaiting_payment" } });
  });

  it("answers 404 for another customer's order and for an unknown number", async () => {
    const { order } = await signedInWithOrder();
    const other = await store.customer();
    const cookie = `${CUSTOMER_SESSION_COOKIE}=${await store.signIn(other)}`;
    expect((await get(order.number, cookie)).status).toBe(404);
    expect((await get("SL999999", cookie)).status).toBe(404);
    expect((await get("../admin", cookie)).status).toBe(404);
  });

  it("needs a customer session", async () => {
    const { order } = await signedInWithOrder();
    const response = await get(order.number);
    expect(response.status).toBe(401);
    expect(JSON.stringify(await response.json())).not.toContain(order.number);
  });

  it("answers 429 from the edge api budget before reading the session", async () => {
    const { order, cookie } = await signedInWithOrder();
    current.ports.edgeLimiter.denyAll();
    const limited = await get(order.number, cookie);
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBe("60");
    expect(current.ports.edgeLimiter.calls).toEqual([{ group: "api", key: "203.0.113.10" }]);
  });

  it("allows only GET", () => {
    for (const method of [route.POST, route.PUT, route.PATCH, route.DELETE]) {
      const response = method();
      expect(response.status).toBe(405);
      expect(response.headers.get("allow")).toBe("GET");
    }
  });
});
