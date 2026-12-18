import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { customers } from "@/server/db/schema";
import type { CustomerId } from "@/server/domain/ids";
import { NotFoundError, RateLimitedError, ValidationError } from "@/server/lib/errors";
import {
  AddressInput,
  ChangePasswordInput,
  DeleteAccountInput,
  MarketingConsentInput,
  ResetPasswordInput,
  VERIFY_EXPIRED_MESSAGE,
} from "@/server/modules/customers";
import { isUniqueViolation } from "@/server/modules/customers/infra/drizzle-customer.repository";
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

/** A request with no IP or user agent (some proxies send neither). */
const bare = () => ({ ...h.rc(), ip: undefined, userAgent: undefined });

describe("requests without an IP or user agent", () => {
  it("still register, verify, log in and reset (rate limited under one 'unknown' key)", async () => {
    const { pendingTicket } = await h.c.customers.registration.register(bare(), h.registerInput());
    const { sessionToken } = await h.c.customers.registration.verifyEmail(bare(), pendingTicket, h.lastCode("nimali@example.test"));
    const list = await h.c.customers.sessions.listSessions({ ...bare(), actor: (await h.c.customers.sessions.resolve(sessionToken)).actor }, sessionToken);
    expect(list[0]).toMatchObject({ userAgent: null, current: true });
    await expect(h.c.customers.auth.login(bare(), { email: "nimali@example.test", password: "Frames-for-Thaththa-2026" })).resolves.toHaveProperty("next", "session");
    await expect(h.c.customers.auth.requestPasswordReset(bare(), "nimali@example.test")).resolves.toBeDefined();
  });
});

describe("OTP edge cases", () => {
  it("says '1 attempt left' in the singular", async () => {
    const { pendingTicket } = await h.c.customers.registration.register(h.rc(), h.registerInput());
    const code = h.lastCode("nimali@example.test");
    const wrong = code === "000000" ? "000001" : "000000";
    for (let i = 0; i < 3; i++) await h.c.customers.registration.verifyEmail(h.rc(), pendingTicket, wrong).catch(() => undefined);
    await expect(h.c.customers.registration.verifyEmail(h.rc(), pendingTicket, wrong)).rejects.toThrow("That code isn't right. 1 attempt left.");
  });

  it("caps guesses per IP across emails", async () => {
    for (let i = 0; i < 50; i++) await h.c.ports.rateLimiter.hit("otp-verify:ip:203.0.113.10", { limit: 50, windowSeconds: 3600 });
    const { pendingTicket } = await h.c.customers.registration.register(h.rc(undefined, { ip: "198.51.100.1" }), h.registerInput());
    await expect(h.c.customers.registration.verifyEmail(h.rc(), pendingTicket, "123456")).rejects.toBeInstanceOf(RateLimitedError);
  });

  it("refuses a reset ticket for email verification and a verify ticket for a resend of a reset", async () => {
    const customer = await h.customer();
    const { pendingTicket } = await h.c.customers.auth.requestPasswordReset(h.rc(), customer.email);
    await expect(h.c.customers.registration.verifyEmail(h.rc(), pendingTicket, "123456")).rejects.toThrow(VERIFY_EXPIRED_MESSAGE);
    await expect(h.c.customers.registration.resendCode(h.rc(), undefined, "reset_password")).rejects.toBeInstanceOf(ValidationError);
  });

  it("resends a reset code to a real account after the cooldown", async () => {
    const customer = await h.customer();
    const { pendingTicket } = await h.c.customers.auth.requestPasswordReset(h.rc(), customer.email);
    h.c.ports.clock.advance(61_000);
    await h.c.customers.registration.resendCode(h.rc(), pendingTicket, "reset_password");
    expect(h.subjectsTo(customer.email)).toHaveLength(2);
  });
});

describe("accounts that change state mid-flow", () => {
  it("won't verify or reset an account that was disabled after the code was sent", async () => {
    const { pendingTicket } = await h.c.customers.registration.register(h.rc(), h.registerInput());
    const code = h.lastCode("nimali@example.test");
    await testDb.db.update(customers).set({ status: "disabled" });
    await expect(h.c.customers.registration.verifyEmail(h.rc(), pendingTicket, code)).rejects.toThrow(VERIFY_EXPIRED_MESSAGE);
    expect(h.subjectsTo("nimali@example.test")).toHaveLength(1);
  });

  it("won't reset a password for an account disabled after the request", async () => {
    const customer = await h.customer();
    const { pendingTicket } = await h.c.customers.auth.requestPasswordReset(h.rc(), customer.email);
    const code = h.lastCode(customer.email);
    await testDb.db.update(customers).set({ status: "disabled" }).where(eq(customers.id, customer.id));
    const password = "A-brand-new-frame-2027";
    await expect(h.c.customers.auth.resetPassword(h.rc(), pendingTicket, { code, password, confirmPassword: password })).rejects.toBeInstanceOf(ValidationError);
  });

  it("sends no reset code to a disabled account", async () => {
    const customer = await h.customer({ status: "disabled" });
    await h.c.customers.auth.requestPasswordReset(h.rc(), customer.email);
    expect(h.c.ports.email.sent).toEqual([]);
  });

  it("ends the session of a customer who has been disabled", async () => {
    const customer = await h.customer();
    const token = await h.signIn(customer);
    await testDb.db.update(customers).set({ status: "disabled" }).where(eq(customers.id, customer.id));
    expect((await h.c.customers.sessions.resolve(token)).actor.type).toBe("anonymous");
    await expect(h.c.customers.account.getProfile(h.customerRc(customer))).rejects.toBeInstanceOf(NotFoundError);
    await expect(h.c.customers.privacy.exportData(h.customerRc(customer))).rejects.toBeInstanceOf(NotFoundError);
  });

  it("logging out with no session does nothing", async () => {
    await expect(h.c.customers.auth.logout(h.rc(), undefined)).resolves.toBeUndefined();
    expect(await h.auditActions()).toEqual([]);
  });
});

describe("account edge cases", () => {
  it("refuses changing to the same email", async () => {
    const customer = await h.customer();
    const error = await h.c.customers.account.requestEmailChange(h.customerRc(customer), { newEmail: customer.email, password: customer.password }).catch((e: unknown) => e);
    expect((error as ValidationError).fieldErrors?.newEmail).toBeDefined();
  });

  it("lets a verified customer pass the verified guard", () => {
    const actor = h.c.customers.guard.requireVerifiedCustomer(h.rc({ type: "customer", id: "c-1" as CustomerId, verified: true }));
    expect(actor.id).toBe("c-1");
  });

  it("removes a non-default address and refuses one that doesn't exist", async () => {
    const customer = await h.customer({ addresses: 2 });
    const rc = h.customerRc(customer);
    const other = (await h.c.customers.addresses.listAddresses(rc)).find((a) => !a.isDefault);
    await h.c.customers.addresses.removeAddress(rc, other?.id ?? "");
    expect(await h.c.customers.addresses.listAddresses(rc)).toHaveLength(1);
    await expect(h.c.customers.addresses.removeAddress(rc, "7c9e6679-7425-40de-944b-e07fc1f90ae7")).rejects.toBeInstanceOf(NotFoundError);
    const [only] = await h.c.customers.addresses.listAddresses(rc);
    await h.c.customers.addresses.removeAddress(rc, only?.id ?? "");
    expect(await h.c.customers.addresses.listAddresses(rc)).toEqual([]);
    await expect(h.c.customers.addresses.addAddress(rc, AddressInput.parse({ recipientName: "Nimali", line1: "5, Lake Drive", city: "Kandy", district: "Kandy" }))).resolves.toBeDefined();
    expect((await h.c.customers.addresses.listAddresses(rc))[0]?.isDefault).toBe(true);
  });

  it("exports an account that has never logged in or verified", async () => {
    const customer = await h.customer({ verified: false });
    const data = await h.c.customers.privacy.exportData(h.customerRc(customer));
    expect(data.account).toMatchObject({ emailVerifiedAt: null, lastLoginAt: null });
  });
});

describe("input schemas", () => {
  it("turns empty optional address fields into null", () => {
    const parsed = AddressInput.parse({ recipientName: "Nimali", line1: "5, Lake Drive", line2: "", city: "Kandy", district: "Kandy", postalCode: "" });
    expect(parsed).toMatchObject({ line2: null, postalCode: null, label: "Home", makeDefault: false });
  });

  it("checks that new passwords match", () => {
    expect(ResetPasswordInput.safeParse({ code: "123456", password: "a", confirmPassword: "b" }).success).toBe(false);
    expect(ChangePasswordInput.safeParse({ currentPassword: "x", newPassword: "a", confirmPassword: "b" }).success).toBe(false);
  });

  it("needs the word DELETE to delete an account, and on/off for marketing", () => {
    expect(DeleteAccountInput.safeParse({ password: "x", confirmation: "delete" }).success).toBe(false);
    expect(DeleteAccountInput.safeParse({ password: "x", confirmation: " DELETE " }).success).toBe(true);
    expect(MarketingConsentInput.safeParse({ consent: "yes" }).success).toBe(false);
  });

  it("recognises a wrapped unique violation", () => {
    expect(isUniqueViolation({ cause: { code: "23505" } })).toBe(true);
    expect(isUniqueViolation(new Error("other"))).toBe(false);
    expect(isUniqueViolation(null)).toBe(false);
  });
});
