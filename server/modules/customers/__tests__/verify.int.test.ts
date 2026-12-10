import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { emailOtps } from "@/server/db/schema";
import { RateLimitedError, ValidationError } from "@/server/lib/errors";
import { hashOtpCode } from "@/server/modules/customers/domain/otp";
import { OTP_EXPIRED_MESSAGE, OTP_LIMITS, OTP_TTL_MS, VERIFY_EXPIRED_MESSAGE } from "@/server/modules/customers";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { createCustomerHarness, type CustomerHarness } from "./customer-harness";

let testDb: TestDb;
let h: CustomerHarness;
let ticket: string;
const EMAIL = "nimali@example.test";

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  h = createCustomerHarness(testDb.db);
  ({ pendingTicket: ticket } = await h.c.customers.registration.register(h.rc(), h.registerInput()));
});

const verify = (code: string, t: string | undefined = ticket) => h.c.customers.registration.verifyEmail(h.rc(), t, code);
const wrongCode = (code: string) => (code === "000000" ? "000001" : "000000");
async function messageOf(promise: Promise<unknown>): Promise<string> {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(ValidationError);
  return (error as ValidationError).fieldErrors?.code?.[0] ?? "";
}

describe("verify email", () => {
  it("stores only the HMAC of the code, never the code", async () => {
    const code = h.lastCode(EMAIL);
    const [row] = await testDb.db.select().from(emailOtps);
    expect(row?.codeHash).toBe(await hashOtpCode(h.c.ports.hmac, { purpose: "verify_email", email: EMAIL, code }));
    expect(JSON.stringify(row)).not.toContain(code);
  });

  it("verifies with the right code and signs the customer in", async () => {
    const { sessionToken } = await verify(h.lastCode(EMAIL));
    const { actor, identity } = await h.c.customers.sessions.resolve(sessionToken);
    expect(actor).toMatchObject({ type: "customer", verified: true });
    expect(identity?.email).toBe(EMAIL);
    expect(await h.auditActions()).toContain("customer.email_verified");
  });

  it("counts wrong codes down and refuses the right one after 5 wrong tries", async () => {
    const code = h.lastCode(EMAIL);
    expect(await messageOf(verify(wrongCode(code)))).toBe("That code isn't right. 4 attempts left.");
    for (let i = 0; i < 3; i++) await verify(wrongCode(code)).catch(() => undefined);
    expect(await messageOf(verify(wrongCode(code)))).toBe("That code isn't right. Send a new one.");
    expect(await messageOf(verify(code))).toBe(OTP_EXPIRED_MESSAGE);
  });

  it("refuses an expired code", async () => {
    const code = h.lastCode(EMAIL);
    h.c.ports.clock.advance(OTP_TTL_MS);
    expect(await messageOf(verify(code))).toBe(OTP_EXPIRED_MESSAGE);
  });

  it("refuses a code that was already used", async () => {
    const code = h.lastCode(EMAIL);
    await verify(code);
    expect(await messageOf(verify(code))).toBe(OTP_EXPIRED_MESSAGE);
  });

  it("refuses a missing, tampered or expired ticket", async () => {
    const code = h.lastCode(EMAIL);
    expect(await messageOf(h.c.customers.registration.verifyEmail(h.rc(), undefined, code))).toBe(VERIFY_EXPIRED_MESSAGE);
    expect(await messageOf(verify(code, `${ticket}x`))).toBe(VERIFY_EXPIRED_MESSAGE);
    h.c.ports.clock.advance(31 * 60_000);
    expect(await messageOf(verify(code))).toBe(VERIFY_EXPIRED_MESSAGE);
  });

  it("rejects an older code once a new one has been sent", async () => {
    const old = h.lastCode(EMAIL);
    h.c.ports.clock.advance(61_000);
    ({ pendingTicket: ticket } = await h.c.customers.registration.resendCode(h.rc(), ticket, "verify_email"));
    const fresh = h.lastCode(EMAIL);
    expect(fresh).not.toBe(old);
    expect(await messageOf(verify(old))).toMatch(/isn't right/);
    await expect(verify(fresh)).resolves.toHaveProperty("sessionToken");
  });
});

describe("resend", () => {
  it("waits 60 seconds between codes", async () => {
    await expect(h.c.customers.registration.resendCode(h.rc(), ticket, "verify_email")).rejects.toBeInstanceOf(RateLimitedError);
    h.c.ports.clock.advance(61_000);
    await h.c.customers.registration.resendCode(h.rc(), ticket, "verify_email");
    expect(h.subjectsTo(EMAIL)).toHaveLength(2);
  });

  it("waits 60 seconds even for an email without an account (no enumeration)", async () => {
    const { pendingTicket } = await h.c.customers.auth.requestPasswordReset(h.rc(), "nobody@example.test");
    await expect(h.c.customers.registration.resendCode(h.rc(), pendingTicket, "reset_password")).rejects.toBeInstanceOf(RateLimitedError);
    h.c.ports.clock.advance(61_000);
    await expect(h.c.customers.registration.resendCode(h.rc(), pendingTicket, "reset_password")).resolves.toHaveProperty("pendingTicket");
    expect(h.subjectsTo("nobody@example.test")).toEqual([]);
  });

  it("sends at most 5 codes an hour to one email", async () => {
    for (let i = 0; i < 8; i++) {
      h.c.ports.clock.advance(61_000);
      ({ pendingTicket: ticket } = await h.c.customers.registration.resendCode(h.rc(), ticket, "verify_email"));
    }
    expect(h.subjectsTo(EMAIL)).toHaveLength(OTP_LIMITS.sendPerEmail.limit);
  });

  it("sends at most 20 codes an hour from one IP", async () => {
    const ip = "198.51.100.20";
    // Twenty codes already sent from this IP (to other addresses) this hour.
    for (let i = 0; i < OTP_LIMITS.sendPerIp.limit; i++) await h.c.ports.rateLimiter.hit(`otp-send:ip:${ip}`, OTP_LIMITS.sendPerIp);
    h.c.ports.clock.advance(61_000);
    await h.c.customers.registration.resendCode(h.rc(undefined, { ip }), ticket, "verify_email");
    expect(h.subjectsTo(EMAIL)).toHaveLength(1);
  });

  it("sends nothing for an account that is already verified", async () => {
    await verify(h.lastCode(EMAIL));
    h.c.ports.clock.advance(61_000);
    await h.c.customers.registration.resendCode(h.rc(), ticket, "verify_email");
    expect(h.subjectsTo(EMAIL)).toHaveLength(1);
  });
});

describe("describe pending", () => {
  it("shows the masked address and when a new code can be sent", async () => {
    const sentAt = h.c.ports.clock.now().getTime();
    await expect(h.c.customers.registration.describePending(ticket, "verify_email")).resolves.toEqual({
      maskedEmail: "n***@example.test",
      resendAvailableAt: new Date(sentAt + 60_000).toISOString(),
    });
  });

  it("returns null for a missing ticket or one for another purpose", async () => {
    await expect(h.c.customers.registration.describePending(undefined, "verify_email")).resolves.toBeNull();
    await expect(h.c.customers.registration.describePending(ticket, "reset_password")).resolves.toBeNull();
  });
});

describe("resend result", () => {
  it("returns when the next code can be requested", async () => {
    h.c.ports.clock.advance(61_000);
    const now = h.c.ports.clock.now().getTime();
    const result = await h.c.customers.registration.resendCode(h.rc(), ticket, "verify_email");
    expect(result.resendAvailableAt).toBe(new Date(now + 60_000).toISOString());
  });
});
