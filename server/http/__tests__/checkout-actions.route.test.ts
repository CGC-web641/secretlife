import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { runAction, type ActionRuntime } from "@/server/http/action";
import { readCartSession } from "@/server/http/cart-cookie";
import { createOrderAction, validateCartAction, type CartCookieAccess } from "@/server/http/checkout-actions";
import type { Actor } from "@/server/domain/request-context";
import { createCheckoutHarness, type CheckoutHarness } from "@/server/modules/checkout/__tests__/checkout-harness";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";

const ORIGIN = "http://localhost:3000";
let testDb: TestDb;
let h: CheckoutHarness;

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

const runtime = (actor: Actor, origin = ORIGIN): ActionRuntime => ({
  headers: new Headers({ origin }),
  cookie: { get: () => "session", set: () => undefined, clear: () => undefined },
  createContainer: () => h.c,
  resolveActor: async () => actor,
});

/** A signed cart cookie, and a line whose photo is in that cart. */
async function cartWithLine(): Promise<{ readonly jar: CartCookieAccess & { cleared: number }; readonly line: Awaited<ReturnType<CheckoutHarness["line"]>> }> {
  const session = await readCartSession(undefined, { hmac: h.c.ports.hmac, random: h.c.ports.random });
  const cartId = session.ensure();
  const value = (await session.newCookie()) ?? "";
  const line = { ...(await h.line()), photoUploadIds: [await h.photo({ ownerRef: cartId })] };
  const jar = { cleared: 0, get: () => value, clear() { this.cleared++; } };
  return { jar, line };
}

describe("createOrder action", () => {
  it("places the order with the cart from the signed cookie, then clears the cookie", async () => {
    const { jar, line } = await cartWithLine();
    const result = await runAction(runtime(h.rc.actor), createOrderAction(jar), h.input([line]));
    expect(result).toMatchObject({ ok: true, data: { method: "bank" } });
    expect(jar.cleared).toBe(1);
  });

  it("keeps the cart cookie when the order fails", async () => {
    const { jar, line } = await cartWithLine();
    const result = await runAction(runtime(h.rc.actor), createOrderAction(jar), h.input([{ ...line, qty: 1, photoUploadIds: [] }]));
    expect(result).toMatchObject({ ok: false, error: { code: "VALIDATION", fieldErrors: { "items.0.photoUploadIds": expect.any(Array) } } });
    expect(jar.cleared).toBe(0);
  });

  it("ignores a forged cart cookie (its photos are refused)", async () => {
    const { line } = await cartWithLine();
    const forged = { cleared: 0, get: () => "cart-abcdefghijklmnop.forged", clear() { this.cleared++; } };
    const result = await runAction(runtime(h.rc.actor), createOrderAction(forged), h.input([line]));
    expect(result).toMatchObject({ ok: false, error: { code: "VALIDATION" } });
  });

  it("refuses visitors, staff and cross-site requests before any work", async () => {
    const { jar, line } = await cartWithLine();
    const input = h.input([line]);
    expect(await runAction(runtime({ type: "anonymous" }), createOrderAction(jar), input)).toMatchObject({ ok: false, error: { code: "UNAUTHORIZED" } });
    expect(await runAction(runtime({ type: "admin", id: h.customerId as never, role: "owner" }), createOrderAction(jar), input)).toMatchObject({ ok: false, error: { code: "UNAUTHORIZED" } });
    expect(await runAction(runtime(h.rc.actor, "https://evil.example"), createOrderAction(jar), input)).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    expect(await h.orders()).toHaveLength(0);
  });

  it("rejects a client-sent total and an oversized body", async () => {
    const { jar, line } = await cartWithLine();
    expect(await runAction(runtime(h.rc.actor), createOrderAction(jar), { ...h.input([line]), totalCents: 1 })).toMatchObject({ ok: false, error: { code: "VALIDATION" } });
    expect(await runAction(runtime(h.rc.actor), createOrderAction(jar), { ...h.input([line]), contactName: "x".repeat(70_000) })).toMatchObject({ ok: false, error: { message: "The request is too large." } });
  });
});

describe("validateCart action", () => {
  it("reports problems per line for a signed-in customer", async () => {
    const line = await h.line();
    const { photoUploadIds, personalisation: _p, ...rest } = line;
    const result = await runAction(runtime(h.rc.actor), validateCartAction, { items: [{ ...rest, photoUploadIds, shownUnitCents: 549_000 }] });
    expect(result).toEqual({ ok: true, data: { ok: true, lines: [{ index: 0, problems: [] }] } });
  });
});
