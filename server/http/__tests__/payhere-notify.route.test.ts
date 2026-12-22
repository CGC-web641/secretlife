import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { wireServices, assembleContainer, type Container } from "@/server/container";
import { InternalError } from "@/server/lib/errors";
import { createPaymentsHarness, signedNotify, type PaymentsHarness } from "@/server/modules/payments/__tests__/payments-harness";
import { createTestPorts } from "@/tests/setup/test-container";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";

let testDb: TestDb;
let h: PaymentsHarness;
let current: Container;

// Boundary: swap the per-request container for one wired with fakes and PGlite.
vi.mock("@/server/container", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/container")>()),
  createRequestContainer: () => current,
}));

const route = await import("@/app/api/payhere/notify/route");
const URL = "http://localhost:3000/api/payhere/notify";
const FORM = { "content-type": "application/x-www-form-urlencoded" };

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  h = await createPaymentsHarness(testDb.db);
  current = h.c;
});

const post = (body: BodyInit, headers: Record<string, string> = FORM) => route.POST(new Request(URL, { method: "POST", headers, body }), undefined);

describe("POST /api/payhere/notify", () => {
  it("processes a signed form-encoded notify and answers 200 with a fixed body", async () => {
    const { order, attempt } = await h.cardOrder();
    const response = await post(signedNotify({ orderId: attempt.payhereOrderId, amount: attempt.amountStr, statusCode: "2" }).toString());
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("OK");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect((await h.orderRow(order.id)).paymentStatus).toBe("paid");
    expect(h.c.ports.cache.all().tags).toContain("dashboard"); // revenue changed: the overview is purged
  });

  it("is never rate limited or human-checked: PayHere's server must always get through (guide §10.1)", async () => {
    const { order, attempt } = await h.cardOrder();
    h.c.ports.edgeLimiter.denyAll();
    const response = await post(signedNotify({ orderId: attempt.payhereOrderId, amount: attempt.amountStr, statusCode: "2" }).toString());
    expect(response.status).toBe(200);
    expect((await h.orderRow(order.id)).paymentStatus).toBe("paid");
    expect(h.c.ports.edgeLimiter.calls).toHaveLength(0);
  });

  it("needs no origin, cookie or same-site header (the signature authenticates it)", async () => {
    const { order, attempt } = await h.cardOrder();
    const body = signedNotify({ orderId: attempt.payhereOrderId, amount: attempt.amountStr, statusCode: "2" }).toString();
    const response = await post(body, { ...FORM, origin: "https://www.payhere.lk", "sec-fetch-site": "cross-site" });
    expect(response.status).toBe(200);
    expect((await h.orderRow(order.id)).paymentStatus).toBe("paid");
  });

  it("treats a JSON body as malformed: 200, nothing stored, nothing changed", async () => {
    const { order, attempt } = await h.cardOrder();
    const json = JSON.stringify(Object.fromEntries(signedNotify({ orderId: attempt.payhereOrderId, amount: attempt.amountStr, statusCode: "2" })));
    const response = await post(json, { "content-type": "application/json" });
    expect(response.status).toBe(200);
    expect(await h.events()).toHaveLength(0);
    expect((await h.orderRow(order.id)).paymentStatus).toBe("pending");
  });

  it("rejects a body over 16 KB with 413", async () => {
    const response = await post(`merchant_id=1&padding=${"x".repeat(17 * 1024)}`);
    expect(response.status).toBe(413);
    expect(await h.events()).toHaveLength(0);
  });

  it("never echoes the request back, even for a forged notify", async () => {
    const { attempt } = await h.cardOrder();
    const body = signedNotify({ orderId: attempt.payhereOrderId, amount: attempt.amountStr, statusCode: "2", md5sig: "<script>EVIL</script>", extra: { custom_1: "ECHO-ME" } }).toString();
    const response = await post(body);
    expect(response.status).toBe(200);
    const text = await response.text();
    expect(text).toBe("OK");
    expect(text).not.toContain("ECHO-ME");
  });

  it("answers 500 when the database fails, so PayHere retries", async () => {
    const { attempt } = await h.cardOrder();
    const fail = async () => { throw new InternalError("outbox down"); };
    const ports = { ...createTestPorts(testDb.db), outbox: { enqueue: fail, enqueueMany: fail } };
    current = assembleContainer(wireServices(ports), { env: h.c.env, rc: h.c.rc, ports, enforceRateLimit: h.c.enforceRateLimit, dispose: async () => {} });
    const response = await post(signedNotify({ orderId: attempt.payhereOrderId, amount: attempt.amountStr, statusCode: "2" }).toString());
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain(attempt.payhereOrderId);
    expect(await h.events()).toHaveLength(0);
  });

  it.each(["GET", "PUT", "PATCH", "DELETE"] as const)("answers %s with 405 and Allow: POST", (method) => {
    const response = route[method]();
    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("POST");
  });
});
