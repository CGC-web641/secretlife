import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { runAction, type ActionDefinition, type ActionRuntime, type SessionCookie } from "@/server/http/action";
import {
  CUSTOMER_COOKIE_CLEAR,
  CUSTOMER_PENDING_COOKIE,
  CUSTOMER_PENDING_COOKIE_OPTIONS,
  CUSTOMER_SESSION_COOKIE,
  CUSTOMER_SESSION_COOKIE_OPTIONS,
} from "@/server/http/customer-cookie";
import { createCustomerHarness, type CustomerHarness } from "@/server/modules/customers/__tests__/customer-harness";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";

const ORIGIN = "http://localhost:3000"; // APP_URL of the test environment
let testDb: TestDb;
let h: CustomerHarness;

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  h = createCustomerHarness(testDb.db);
});

const jar = (value?: string): SessionCookie => ({ get: () => value, set: () => undefined, clear: () => undefined });

/** The storefront realm: the customer cookie, resolved by the customers module (as next-customer.ts does). */
const customerRuntime = (cookie?: string): ActionRuntime => ({
  headers: new Headers({ origin: ORIGIN }), cookie: jar(cookie), createContainer: () => h.c,
  resolveActor: async (container, raw) => (await container.customers.sessions.resolve(raw)).actor,
});

/** The staff realm, given a customer's token in its cookie. */
const staffRuntime = (cookie?: string): ActionRuntime => ({
  headers: new Headers({ origin: ORIGIN }), cookie: jar(cookie), createContainer: () => h.c,
  resolveActor: async (container, raw) => (await container.auth.sessions.resolve(raw)).actor,
});

const Empty = z.object({}).strict();
const who = (auth: "public" | "staff" | "customer"): ActionDefinition<typeof Empty, unknown> => ({
  name: "test.who", schema: Empty, auth, handler: vi.fn(async ({ rc }) => rc.actor),
});

describe("customer actions (runAction, storefront realm)", () => {
  it("refuses a signed-out visitor before any work", async () => {
    const def = who("customer");
    await expect(runAction(customerRuntime(), def, {})).resolves.toMatchObject({ ok: false, error: { code: "UNAUTHORIZED" } });
    expect(def.handler).not.toHaveBeenCalled();
  });

  it("gives the handler the customer actor from the customer cookie", async () => {
    const customer = await h.customer();
    const token = await h.signIn(customer);
    await expect(runAction(customerRuntime(token), who("customer"), {})).resolves.toEqual({
      ok: true, data: { type: "customer", id: customer.id, verified: true },
    });
  });

  it("never lets a customer session run a staff action", async () => {
    const token = await h.signIn(await h.customer());
    const def = who("staff");
    await expect(runAction(customerRuntime(token), def, {})).resolves.toMatchObject({ ok: false, error: { code: "UNAUTHORIZED" } });
    await expect(runAction(staffRuntime(token), def, {})).resolves.toMatchObject({ ok: false, error: { code: "UNAUTHORIZED" } });
    expect(def.handler).not.toHaveBeenCalled();
  });

  it("does not accept a customer token in the staff realm as anyone", async () => {
    const token = await h.signIn(await h.customer());
    await expect(runAction(staffRuntime(token), who("public"), {})).resolves.toEqual({ ok: true, data: { type: "anonymous" } });
  });

  it("refuses a cross-origin request", async () => {
    const runtime = { ...customerRuntime(), headers: new Headers({ origin: "https://evil.example" }) };
    await expect(runAction(runtime, who("public"), {})).resolves.toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
  });
});

describe("customer cookies", () => {
  it("is __Host-, HttpOnly, Secure, SameSite=Lax, Path=/ for 30 days", () => {
    expect(CUSTOMER_SESSION_COOKIE).toBe("__Host-sl_customer");
    expect(CUSTOMER_SESSION_COOKIE_OPTIONS).toEqual({ httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 30 * 24 * 60 * 60 });
  });

  it("keeps the pending ticket for 30 minutes and clears both with matching attributes", () => {
    expect(CUSTOMER_PENDING_COOKIE).toBe("__Host-sl_pending");
    expect(CUSTOMER_PENDING_COOKIE_OPTIONS.maxAge).toBe(30 * 60);
    expect(CUSTOMER_COOKIE_CLEAR).toEqual({ ...CUSTOMER_SESSION_COOKIE_OPTIONS, maxAge: 0 });
  });
});
