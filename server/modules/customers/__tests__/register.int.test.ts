import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FakeHumanVerifier } from "@/server/adapters/human-check/types";
import { consents, customerAddresses, customers, emailOtps } from "@/server/db/schema";
import { RateLimitedError, ValidationError } from "@/server/lib/errors";
import { RegisterInput, REGISTER_LIMITS } from "@/server/modules/customers";
import { CURRENT_MARKETING_CONSENT, CURRENT_PRIVACY_VERSION, CURRENT_TERMS } from "@/shared/legal/terms-versions";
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

const db = () => testDb.db;

describe("register", () => {
  it("creates an unverified customer, the default address, the accepted versions and emails a code", async () => {
    const result = await h.c.customers.registration.register(h.rc(), h.registerInput({ marketing: "on" }));
    expect(result.pendingTicket).toMatch(/^v1\./);

    const [customer] = await db().select().from(customers).where(eq(customers.email, "nimali@example.test"));
    expect(customer).toMatchObject({
      fullName: "Nimali Perera", emailVerifiedAt: null, status: "active",
      termsVersion: CURRENT_TERMS.version, privacyVersion: CURRENT_PRIVACY_VERSION, marketingConsentVersion: CURRENT_MARKETING_CONSENT.version,
    });
    expect(customer?.passwordHash).toMatch(/^\$argon2id\$/);
    const addresses = await db().select().from(customerAddresses);
    expect(addresses).toEqual([expect.objectContaining({ label: "Home", recipientName: "Nimali Perera", line1: "12, Temple Road", district: "Colombo", isDefault: true })]);
    expect(await db().select({ purpose: consents.purpose, version: consents.version }).from(consents)).toEqual([
      { purpose: "marketing_email", version: CURRENT_MARKETING_CONSENT.version },
    ]);
    expect(h.lastCode("nimali@example.test")).toMatch(/^[0-9]{6}$/);
    expect(await h.auditActions()).toContain("customer.registered");
  });

  it("counts each code sent for the OTP-spike alert, in memory (no database write per send)", async () => {
    await h.c.customers.registration.register(h.rc(), h.registerInput());
    expect(h.c.ports.securityCounters.takeDue(Number.MAX_SAFE_INTEGER)).toEqual({ otp_sent: 1 });
  });

  it("leaves marketing off unless the box is ticked", async () => {
    await h.c.customers.registration.register(h.rc(), h.registerInput());
    const [customer] = await db().select().from(customers);
    expect(customer?.marketingConsentAt).toBeNull();
    expect(await db().select().from(consents)).toEqual([]);
  });

  it("gives an existing email the identical answer and sends the 'already have an account' email instead", async () => {
    const existing = await h.customer({ email: "nimali@example.test" });
    const result = await h.c.customers.registration.register(h.rc(), h.registerInput({ fullName: "Someone Else" }));
    expect(Object.keys(result)).toEqual(["pendingTicket"]);
    expect(h.subjectsTo(existing.email)).toEqual(["You already have a Secret Life account"]);
    expect(await db().select().from(customers)).toHaveLength(1);
    expect(await db().select().from(emailOtps)).toEqual([]);
    expect(await h.auditActions()).toContain("customer.register.duplicate");
  });

  it("refuses a weak, common or email-equal password with a field error", async () => {
    for (const password of ["short", "unbelievable", "nimali@example.test"]) {
      const error = await h.c.customers.registration.register(h.rc(), h.registerInput({ password })).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ValidationError);
      expect((error as ValidationError).fieldErrors?.password?.length).toBeGreaterThan(0);
    }
    expect(await db().select().from(customers)).toEqual([]);
  });

  it("rejects unknown keys, a missing terms tick and a bad postal code at the edge", () => {
    const base = { fullName: "Nimali Perera", email: "n@example.test", password: "x", line1: "12, Temple Road", city: "Nugegoda", district: "Colombo", acceptTerms: "on" };
    expect(RegisterInput.safeParse(base).success).toBe(true);
    expect(RegisterInput.safeParse({ ...base, role: "owner" }).success).toBe(false);
    expect(RegisterInput.safeParse({ ...base, acceptTerms: undefined }).success).toBe(false);
    expect(RegisterInput.safeParse({ ...base, postalCode: "1025" }).success).toBe(false);
    expect(RegisterInput.safeParse({ ...base, district: "Atlantis" }).success).toBe(false);
  });

  it("allows 5 sign-ups an hour per IP", async () => {
    for (let i = 0; i < REGISTER_LIMITS.perIp.limit; i++) {
      await h.c.customers.registration.register(h.rc(), h.registerInput({ email: `n${i}@example.test` }));
    }
    await expect(h.c.customers.registration.register(h.rc(), h.registerInput({ email: "n9@example.test" }))).rejects.toBeInstanceOf(RateLimitedError);
    await expect(h.c.customers.registration.register(h.rc(undefined, { ip: "198.51.100.7" }), h.registerInput({ email: "n9@example.test" }))).resolves.toBeDefined();
  });

  it("does no bot check itself: Turnstile runs in runAction before any database work", async () => {
    const human = new FakeHumanVerifier("good-token");
    const guarded = createCustomerHarness(testDb.db, { human });
    await expect(guarded.c.customers.registration.register(guarded.rc(), guarded.registerInput())).resolves.toBeDefined();
    expect(human.calls).toHaveLength(0);
  });
});
