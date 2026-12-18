import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { adminSessions, adminUsers } from "@/server/db/schema";
import { GoneError, UnauthorizedError } from "@/server/lib/errors";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { createAuthHarness, type AuthHarness, type Staff } from "./auth-harness";

const NEW_PASSWORD = "Kandy-Lake-Frames-77";
let testDb: TestDb;
let h: AuthHarness;
let owner: Staff;

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  h = createAuthHarness(testDb.db);
  owner = await h.staff({ role: "owner" });
});

async function linkToken(type: string): Promise<string> {
  const message = (await h.outboxMessages()).filter((m) => m.type === type).at(-1);
  const { userId, tokenEnc } = message?.payload as { userId: string; tokenEnc: string };
  return h.c.ports.secretBox.decrypt(tokenEnc, `outbox:${type}:${userId}`);
}

describe("auth edge cases", () => {
  it("logout without a session does nothing and doesn't throw", async () => {
    await expect(h.c.auth.sessions.logout(h.rc(), undefined)).resolves.toBeUndefined();
    expect(await h.auditActions()).toEqual([]);
  });

  it("lists sessions without a cookie (none marked current)", async () => {
    await h.signIn(owner);
    const sessions = await h.c.auth.sessions.listSessions(h.adminRc(owner), undefined);
    expect(sessions.every((s) => !s.current)).toBe(true);
  });

  it("works without a client IP or user agent (stored as null, limits keyed as unknown)", async () => {
    const rc = h.rc(undefined, { ip: undefined, userAgent: undefined });
    const { sessionToken } = await h.c.auth.login.login(rc, { email: owner.email, password: owner.password });
    const [row] = await testDb.db.select().from(adminSessions).where(eq(adminSessions.userId, owner.id));
    expect(row).toMatchObject({ ip: null, userAgent: null });
    await expect(h.c.auth.mfa.verifyTotp(rc, sessionToken, h.totpNow(owner))).resolves.toEqual(expect.any(String));
    await expect(h.c.auth.login.login(rc, { email: "nobody@secretlife.test", password: "x" })).rejects.toBeInstanceOf(UnauthorizedError);
    await h.c.auth.onboarding.requestPasswordReset(rc, "nobody@secretlife.test");
  });

  it("rejects an invite whose account was disabled before it was accepted", async () => {
    const { userId } = await h.c.auth.onboarding.inviteUser(h.adminRc(owner), { email: "late@secretlife.test", name: "Late Joiner", role: "designer" });
    const token = await linkToken("admin.invite");
    await testDb.db.update(adminUsers).set({ status: "disabled" }).where(eq(adminUsers.id, userId));
    await expect(h.c.auth.onboarding.acceptInvite(h.rc(), { token, password: NEW_PASSWORD, confirmPassword: NEW_PASSWORD }))
      .rejects.toBeInstanceOf(GoneError);
  });

  it("rejects a reset link once the account has been disabled", async () => {
    const designer = await h.staff();
    await h.c.auth.onboarding.requestPasswordReset(h.rc(), designer.email);
    const token = await linkToken("admin.password_reset");
    await testDb.db.update(adminUsers).set({ status: "disabled" }).where(eq(adminUsers.id, designer.id));
    await expect(h.c.auth.onboarding.resetPassword(h.rc(), { token, password: NEW_PASSWORD, confirmPassword: NEW_PASSWORD }))
      .rejects.toBeInstanceOf(GoneError);
  });

  it("rejects a reset for a password equal to the email", async () => {
    await h.c.auth.onboarding.requestPasswordReset(h.rc(), owner.email);
    const token = await linkToken("admin.password_reset");
    await expect(h.c.auth.onboarding.resetPassword(h.rc(), { token, password: owner.email, confirmPassword: owner.email }))
      .rejects.toMatchObject({ status: 400 });
  });

  it("rejects a recovery code from a session whose user has no 2FA (enrolment pending)", async () => {
    const fresh = await h.staff({ totp: false });
    const { sessionToken } = await h.c.auth.login.login(h.rc(), { email: fresh.email, password: fresh.password });
    await expect(h.c.auth.mfa.verifyRecoveryCode(h.rc(), sessionToken, "AAAA-BBBB-CCCC-DDDD")).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it("asks to restart setup when the pending secret is missing", async () => {
    const fresh = await h.staff({ totp: false });
    const { sessionToken } = await h.c.auth.login.login(h.rc(), { email: fresh.email, password: fresh.password });
    await expect(h.c.auth.mfa.confirmTotpEnrolment(h.rc(), sessionToken, "123456")).rejects.toMatchObject({ status: 409 });
  });
});
