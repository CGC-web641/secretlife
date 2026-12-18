import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { customerGateRedirect, loginPath } from "@/server/http/customer-gate";
import { createCustomerHarness, type CustomerHarness } from "@/server/modules/customers/__tests__/customer-harness";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";

// The /checkout page calls requireCustomerPage("/checkout", { verified: true }), which resolves
// the customer cookie and applies customerGateRedirect. These cases run that decision against
// real sessions (PGlite) without a Next request.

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

const CHECKOUT = { returnTo: "/checkout", verified: true } as const;
const gate = async (raw: string | undefined) => customerGateRedirect((await h.c.customers.sessions.resolve(raw)).identity, CHECKOUT);

describe("/checkout gate", () => {
  it("sends a signed-out visitor to /login?returnTo=/checkout", async () => {
    await expect(gate(undefined)).resolves.toBe("/login?returnTo=%2Fcheckout");
  });

  it("treats an unknown or staff token as signed out", async () => {
    await expect(gate("forged-token")).resolves.toBe("/login?returnTo=%2Fcheckout");
  });

  it("lets a verified customer in", async () => {
    await expect(gate(await h.signIn(await h.customer()))).resolves.toBeNull();
  });

  it("sends a session whose email isn't confirmed to /verify-email", () => {
    expect(customerGateRedirect({ verified: false }, CHECKOUT)).toBe("/verify-email");
  });

  it("lets an unverified customer use pages that don't need a confirmed email", () => {
    expect(customerGateRedirect({ verified: false }, { returnTo: "/account", verified: false })).toBeNull();
  });

  it("never builds a login link to another site", () => {
    expect(loginPath("//evil.example/checkout")).toBe("/login?returnTo=%2Faccount");
    expect(loginPath("https://evil.example")).toBe("/login?returnTo=%2Faccount");
  });
});
