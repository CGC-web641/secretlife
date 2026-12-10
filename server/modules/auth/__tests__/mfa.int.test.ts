import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { adminRecoveryCodes, adminUsers } from "@/server/db/schema";
import { ConflictError, UnauthorizedError } from "@/server/lib/errors";
import { generateTotpCode } from "@/server/modules/auth";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { createAuthHarness, type AuthHarness, type Staff } from "./auth-harness";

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

async function passwordStep(staff: Staff): Promise<string> {
  return (await h.c.auth.login.login(h.rc(), { email: staff.email, password: staff.password })).sessionToken;
}

async function enrol(staff: Staff): Promise<{ sessionToken: string; recoveryCodes: readonly string[] }> {
  const partial = await passwordStep(staff);
  const { secretForManualEntry } = await h.c.auth.mfa.beginTotpEnrolment(partial);
  return h.c.auth.mfa.confirmTotpEnrolment(h.rc(), partial, generateTotpCode(secretForManualEntry, h.c.ports.clock.now()));
}

describe("2FA enrolment", () => {
  it("issues ten recovery codes, stores only their hashes, and signs the staff member in", async () => {
    const staff = await h.staff({ totp: false });
    const { sessionToken, recoveryCodes } = await enrol(staff);
    expect(recoveryCodes).toHaveLength(10);
    const stored = await testDb.db.select().from(adminRecoveryCodes).where(eq(adminRecoveryCodes.userId, staff.id));
    expect(stored).toHaveLength(10);
    for (const code of recoveryCodes) expect(JSON.stringify(stored)).not.toContain(code);
    expect((await h.c.auth.sessions.resolve(sessionToken)).actor.type).toBe("admin");
    expect(await h.auditActions()).toContain("auth.mfa.enrolled");
  });

  it("stores the TOTP secret encrypted and shows the same secret when the page reloads", async () => {
    const staff = await h.staff({ totp: false });
    const partial = await passwordStep(staff);
    const first = await h.c.auth.mfa.beginTotpEnrolment(partial);
    const again = await h.c.auth.mfa.beginTotpEnrolment(partial);
    expect(again.secretForManualEntry).toBe(first.secretForManualEntry);
    expect(first.otpauthUri).toContain(encodeURIComponent(staff.email));
    const [row] = await testDb.db.select().from(adminUsers).where(eq(adminUsers.id, staff.id));
    expect(row?.totpSecretEnc).toMatch(/^v1\./);
    expect(row?.totpSecretEnc).not.toContain(first.secretForManualEntry);
    expect(row?.totpEnabled).toBe(false);
  });

  it("rejects a wrong code during setup and keeps 2FA off", async () => {
    const staff = await h.staff({ totp: false });
    const partial = await passwordStep(staff);
    await h.c.auth.mfa.beginTotpEnrolment(partial);
    await expect(h.c.auth.mfa.confirmTotpEnrolment(h.rc(), partial, "000000")).rejects.toBeInstanceOf(UnauthorizedError);
    const [row] = await testDb.db.select().from(adminUsers).where(eq(adminUsers.id, staff.id));
    expect(row?.totpEnabled).toBe(false);
  });

  it("refuses to start setup again once 2FA is on", async () => {
    const staff = await h.staff();
    await expect(h.c.auth.mfa.beginTotpEnrolment(await passwordStep(staff))).rejects.toBeInstanceOf(ConflictError);
  });

  it("refuses setup without a password-only session", async () => {
    await expect(h.c.auth.mfa.beginTotpEnrolment(undefined)).rejects.toBeInstanceOf(UnauthorizedError);
  });
});

describe("second step", () => {
  it("accepts a recovery code once, and not twice", async () => {
    const staff = await h.staff({ totp: false });
    const { recoveryCodes } = await enrol(staff);
    const code = recoveryCodes[0] ?? "";
    const full = await h.c.auth.mfa.verifyRecoveryCode(h.rc(), await passwordStep(staff), code.toLowerCase());
    expect((await h.c.auth.sessions.resolve(full)).actor.type).toBe("admin");
    await expect(h.c.auth.mfa.verifyRecoveryCode(h.rc(), await passwordStep(staff), code)).rejects.toBeInstanceOf(UnauthorizedError);
    expect(await h.auditActions()).toContain("auth.recovery_code.used");
  });

  it("rejects a TOTP code that was already used (replay)", async () => {
    const staff = await h.staff();
    const code = h.totpNow(staff);
    await h.c.auth.mfa.verifyTotp(h.rc(), await passwordStep(staff), code);
    await expect(h.c.auth.mfa.verifyTotp(h.rc(), await passwordStep(staff), code)).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it("revokes the password-only session after 5 wrong codes", async () => {
    const staff = await h.staff();
    const partial = await passwordStep(staff);
    for (let i = 0; i < 4; i++) {
      await expect(h.c.auth.mfa.verifyTotp(h.rc(), partial, "000000")).rejects.toThrow("That code didn't work");
    }
    await expect(h.c.auth.mfa.verifyTotp(h.rc(), partial, "000000")).rejects.toThrow("Too many wrong codes");
    // Even the right code no longer works on this session.
    await expect(h.c.auth.mfa.verifyTotp(h.rc(), partial, h.totpNow(staff))).rejects.toThrow("Please sign in again.");
    expect((await h.auditActions()).filter((a) => a === "auth.mfa.failure")).toHaveLength(5);
  });

  it("doesn't let a password-only session reach admin services", async () => {
    const staff = await h.staff({ role: "owner" });
    const partial = await passwordStep(staff);
    const { actor } = await h.c.auth.sessions.resolve(partial);
    expect(actor.type).toBe("anonymous");
    await expect(h.c.auth.directory.listUsers(h.rc(actor))).rejects.toMatchObject({ status: 401 });
  });

  it("reports which second step a password-only session needs", async () => {
    const enrolled = await h.staff();
    const fresh = await h.staff({ totp: false });
    expect(await h.c.auth.mfa.pendingStep(await passwordStep(enrolled))).toBe("totp");
    expect(await h.c.auth.mfa.pendingStep(await passwordStep(fresh))).toBe("enrol_totp");
    expect(await h.c.auth.mfa.pendingStep(await h.signIn(enrolled))).toBeNull();
    expect(await h.c.auth.mfa.pendingStep(undefined)).toBeNull();
  });

  it("doesn't accept a full session for the second step", async () => {
    const staff = await h.staff();
    const full = await h.signIn(staff);
    await expect(h.c.auth.mfa.verifyTotp(h.rc(), full, h.totpNow(staff))).rejects.toBeInstanceOf(UnauthorizedError);
  });
});
