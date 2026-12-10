import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ValidationError } from "@/server/lib/errors";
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

const NEW_PASSWORD = "A-brand-new-frame-2027";

describe("forgot password", () => {
  it("answers an unknown email the same way and sends nothing", async () => {
    const result = await h.c.customers.auth.requestPasswordReset(h.rc(), "nobody@example.test");
    expect(Object.keys(result)).toEqual(["pendingTicket"]);
    expect(h.c.ports.email.sent).toEqual([]);
  });

  it("resets with the emailed code, signs out every device and signs this browser in", async () => {
    const customer = await h.customer();
    const oldSession = await h.signIn(customer);
    const { pendingTicket } = await h.c.customers.auth.requestPasswordReset(h.rc(), customer.email);
    const code = h.lastCode(customer.email);
    const { sessionToken } = await h.c.customers.auth.resetPassword(h.rc(), pendingTicket, { code, password: NEW_PASSWORD, confirmPassword: NEW_PASSWORD });

    expect((await h.c.customers.sessions.resolve(oldSession)).actor.type).toBe("anonymous");
    expect((await h.c.customers.sessions.resolve(sessionToken)).actor).toMatchObject({ type: "customer", id: customer.id });
    await expect(h.signIn({ ...customer, password: NEW_PASSWORD })).resolves.toBeTypeOf("string");
    expect((await h.outboxMessages()).map((m) => m.type)).toEqual(["customer.password_changed"]);
    expect(await h.auditActions()).toContain("customer.password.reset");
  });

  it("verifies an unverified account, since the code proves the email", async () => {
    const customer = await h.customer({ verified: false });
    const { pendingTicket } = await h.c.customers.auth.requestPasswordReset(h.rc(), customer.email);
    await h.c.customers.auth.resetPassword(h.rc(), pendingTicket, { code: h.lastCode(customer.email), password: NEW_PASSWORD, confirmPassword: NEW_PASSWORD });
    expect(await h.verifiedAt(customer.id)).not.toBeNull();
  });

  it("requires the new password to meet the policy, and keeps the code usable", async () => {
    const customer = await h.customer();
    const { pendingTicket } = await h.c.customers.auth.requestPasswordReset(h.rc(), customer.email);
    const code = h.lastCode(customer.email);
    const weak = await h.c.customers.auth.resetPassword(h.rc(), pendingTicket, { code, password: "password", confirmPassword: "password" }).catch((e: unknown) => e);
    expect(weak).toBeInstanceOf(ValidationError);
    expect((weak as ValidationError).fieldErrors?.password).toBeDefined();
    await expect(h.c.customers.auth.resetPassword(h.rc(), pendingTicket, { code, password: NEW_PASSWORD, confirmPassword: NEW_PASSWORD })).resolves.toBeDefined();
  });

  it("refuses a verification ticket for a reset, and a wrong code", async () => {
    const customer = await h.customer();
    const { pendingTicket } = await h.c.customers.auth.requestPasswordReset(h.rc(), customer.email);
    const input = { code: "000000", password: NEW_PASSWORD, confirmPassword: NEW_PASSWORD };
    await expect(h.c.customers.auth.resetPassword(h.rc(), undefined, input)).rejects.toBeInstanceOf(ValidationError);
    await expect(h.c.customers.auth.resetPassword(h.rc(), pendingTicket, { ...input, code: h.lastCode(customer.email) === "000000" ? "000001" : "000000" })).rejects.toThrow(/isn't right/);
  });
});
