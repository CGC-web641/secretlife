import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { auditLog } from "@/server/db/schema";
import { RateLimitedError, UnauthorizedError } from "@/server/lib/errors";
import { LOGIN_FAILED_MESSAGE } from "@/server/modules/auth";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { createAuthHarness, type AuthHarness } from "./auth-harness";

let testDb: TestDb;
let h: AuthHarness;

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  h = createAuthHarness(testDb.db);
});

function login(email: string, password: string, ip = "203.0.113.10"): Promise<{ sessionToken: string; next: string }> {
  return h.c.auth.login.login(h.rc(undefined, { ip }), { email, password });
}

async function failure(attempt: Promise<unknown>): Promise<unknown> {
  return attempt.then(() => expect.unreachable("login should fail"), (error: unknown) => error);
}

describe("AdminLoginService.login", () => {
  it("returns a password-only session that still needs the TOTP code", async () => {
    const staff = await h.staff();
    const result = await login(staff.email, staff.password);
    expect(result.next).toBe("totp");
    expect((await h.c.auth.sessions.resolve(result.sessionToken)).actor.type).toBe("anonymous");
  });

  it("asks for 2FA setup when the staff member hasn't enrolled", async () => {
    const staff = await h.staff({ totp: false });
    expect((await login(staff.email, staff.password)).next).toBe("enrol_totp");
  });

  it("gives the same error for a wrong password and an unknown email", async () => {
    const staff = await h.staff();
    const wrongPassword = await failure(login(staff.email, "Not-the-password-1"));
    const unknownEmail = await failure(login("nobody@secretlife.test", staff.password));
    expect(wrongPassword).toBeInstanceOf(UnauthorizedError);
    expect(unknownEmail).toBeInstanceOf(UnauthorizedError);
    expect((wrongPassword as Error).message).toBe(LOGIN_FAILED_MESSAGE);
    expect((unknownEmail as Error).message).toBe(LOGIN_FAILED_MESSAGE);
  });

  it("rejects a disabled staff member, even with the right password", async () => {
    const staff = await h.staff({ status: "disabled" });
    expect(await failure(login(staff.email, staff.password))).toBeInstanceOf(UnauthorizedError);
  });

  it("rejects an invited staff member who has no password yet", async () => {
    const staff = await h.staff({ status: "invited", totp: false });
    expect(await failure(login(staff.email, staff.password))).toBeInstanceOf(UnauthorizedError);
  });

  it("locks out after 5 failures per email and IP, and clears after 15 minutes", async () => {
    const staff = await h.staff();
    for (let i = 0; i < 5; i++) await failure(login(staff.email, "Wrong-password-123"));
    const locked = await failure(login(staff.email, staff.password));
    expect(locked).toBeInstanceOf(RateLimitedError);
    expect((locked as RateLimitedError).retryAfterSeconds).toBeGreaterThan(0);
    // Another IP is not locked out for this account.
    expect((await login(staff.email, staff.password, "198.51.100.7")).next).toBe("totp");
    h.c.ports.clock.advance(15 * 60_000);
    expect((await login(staff.email, staff.password)).next).toBe("totp");
  });

  it("limits one IP to 20 attempts an hour across emails", async () => {
    const staff = await h.staff();
    // The limit is under test, not argon2 (password.unit.test.ts): skip the slow dummy hash, but
    // check that every allowed attempt reaches it.
    const dummyHash = vi.spyOn(h.c.ports.hasher, "verifyDummy").mockResolvedValue(undefined);
    for (let i = 0; i < 20; i++) await failure(login(`guess${i}@secretlife.test`, "Wrong-password-123"));
    expect(await failure(login(staff.email, staff.password))).toBeInstanceOf(RateLimitedError);
    expect(dummyHash).toHaveBeenCalledTimes(20);
  });

  it("queues one owner alert on the 10th failure for an account within an hour", async () => {
    const staff = await h.staff();
    for (let i = 0; i < 11; i++) await failure(login(staff.email, "Wrong-password-123", `198.51.100.${i}`));
    const alerts = (await h.outboxMessages()).filter((m) => m.type === "security.login_failures");
    expect(alerts).toHaveLength(1);
    expect(alerts[0]?.payload).toMatchObject({ userId: staff.id, failures: 10 });
    expect(JSON.stringify(alerts[0]?.payload)).not.toContain(staff.email);
  });

  it("audits success and failure, recording an email hash rather than the email", async () => {
    const staff = await h.staff();
    await failure(login(staff.email, "Wrong-password-123"));
    await login(staff.email, staff.password);
    expect(await h.auditActions()).toEqual(["auth.login.failure", "auth.login.success"]);
    const [row] = await testDb.db.select().from(auditLog).where(eq(auditLog.action, "auth.login.failure"));
    expect(row?.details).toMatchObject({ reason: "wrong_password", emailHash: expect.stringMatching(/^[0-9a-f]{64}$/) });
    expect(JSON.stringify(row?.details)).not.toContain(staff.email);
  });
});
