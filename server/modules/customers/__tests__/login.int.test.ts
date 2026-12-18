import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { auditLog } from "@/server/db/schema";
import { RateLimitedError, UnauthorizedError } from "@/server/lib/errors";
import { CUSTOMER_LOGIN_FAILED_MESSAGE, CUSTOMER_LOGIN_LIMITS } from "@/server/modules/customers";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { createCustomerHarness, type CustomerHarness } from "./customer-harness";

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

const login = (email: string, password: string, ip?: string) =>
  h.c.customers.auth.login(h.rc(undefined, ip ? { ip } : {}), { email, password });

async function failureMessage(promise: Promise<unknown>): Promise<string> {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(UnauthorizedError);
  return (error as Error).message;
}

describe("customer login", () => {
  it("gives a verified customer a session and audits it", async () => {
    const customer = await h.customer();
    const result = await login(customer.email, customer.password);
    expect(result.next).toBe("session");
    const token = result.next === "session" ? result.sessionToken : "";
    expect((await h.c.customers.sessions.resolve(token)).actor).toEqual({ type: "customer", id: customer.id, verified: true });
    expect(await h.auditActions()).toEqual(["customer.login.success"]);
  });

  it("sends an unverified customer a fresh code and the verify step, with no session", async () => {
    const customer = await h.customer({ verified: false });
    const result = await login(customer.email, customer.password);
    expect(result).toEqual({ next: "verify", pendingTicket: expect.stringMatching(/^v1\./) });
    expect(h.lastCode(customer.email)).toMatch(/^[0-9]{6}$/);
  });

  it("answers an unknown email and a wrong password with the same message", async () => {
    const customer = await h.customer();
    const unknown = await failureMessage(login("nobody@example.test", "whatever-password"));
    const wrong = await failureMessage(login(customer.email, "not-the-password"));
    expect(unknown).toBe(CUSTOMER_LOGIN_FAILED_MESSAGE);
    expect(wrong).toBe(unknown);
  });

  it("refuses disabled accounts with the same message, even with the right password", async () => {
    const customer = await h.customer({ status: "disabled" });
    expect(await failureMessage(login(customer.email, customer.password))).toBe(CUSTOMER_LOGIN_FAILED_MESSAGE);
  });

  it("audits failures with a hash of the email, never the email", async () => {
    const customer = await h.customer();
    await login(customer.email, "not-the-password").catch(() => undefined);
    await login("nobody@example.test", "whatever-password").catch(() => undefined);
    const rows = await testDb.db.select({ action: auditLog.action, details: auditLog.details }).from(auditLog);
    expect(rows.map((row) => row.action)).toEqual(["customer.login.failure", "customer.login.failure"]);
    expect(JSON.stringify(rows)).not.toContain("example.test");
    expect(rows.map((row) => (row.details as { reason: string }).reason).sort()).toEqual(["unknown_email", "wrong_password"]);
  });

  it("locks an email+IP after 5 tries in 15 minutes (429), then lets it try again", async () => {
    const customer = await h.customer();
    for (let i = 0; i < CUSTOMER_LOGIN_LIMITS.perAccountAndIp.limit; i++) await login(customer.email, "wrong-password-x").catch(() => undefined);
    await expect(login(customer.email, customer.password)).rejects.toBeInstanceOf(RateLimitedError);
    await expect(login(customer.email, customer.password, "198.51.100.9")).resolves.toHaveProperty("next", "session");
    h.c.ports.clock.advance(15 * 60_000);
    await expect(login(customer.email, customer.password)).resolves.toHaveProperty("next", "session");
  });

  it("limits one IP to 30 tries an hour across emails", async () => {
    // The limit is under test, not argon2 (password.unit.test.ts): skip the slow dummy hash, but
    // check that every allowed attempt reaches it.
    const dummyHash = vi.spyOn(h.c.ports.hasher, "verifyDummy").mockResolvedValue(undefined);
    for (let i = 0; i < CUSTOMER_LOGIN_LIMITS.perIp.limit; i++) await login(`n${i}@example.test`, "whatever-password").catch(() => undefined);
    await expect(login("another@example.test", "whatever-password")).rejects.toBeInstanceOf(RateLimitedError);
    expect(dummyHash).toHaveBeenCalledTimes(CUSTOMER_LOGIN_LIMITS.perIp.limit);
  });
});
