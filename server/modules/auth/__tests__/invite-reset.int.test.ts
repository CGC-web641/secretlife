import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { adminTokens, adminUsers } from "@/server/db/schema";
import { GoneError, NotFoundError, ValidationError } from "@/server/lib/errors";
import { INVITE_TTL_MS, RESET_TTL_MS } from "@/server/modules/auth";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { createAuthHarness, STAFF_PASSWORD, type AuthHarness, type Staff } from "./auth-harness";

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

/** The raw token from the latest outbox email of `type` (what the email link would carry). */
async function tokenFromOutbox(type: string): Promise<string> {
  const message = (await h.outboxMessages()).filter((m) => m.type === type).at(-1);
  const { userId, tokenEnc } = message?.payload as { userId: string; tokenEnc: string };
  return h.c.ports.secretBox.decrypt(tokenEnc, `outbox:${type}:${userId}`);
}

async function invite(email = "new.designer@secretlife.test"): Promise<string> {
  await h.c.auth.onboarding.inviteUser(h.adminRc(owner), { email, name: "New Designer", role: "designer" });
  return tokenFromOutbox("admin.invite");
}

describe("invites", () => {
  it("invite → accept → must set up 2FA before reaching admin", async () => {
    const token = await invite();
    const accepted = await h.c.auth.onboarding.acceptInvite(h.rc(), { token, password: NEW_PASSWORD, confirmPassword: NEW_PASSWORD });
    expect(accepted.next).toBe("enrol_totp");
    expect((await h.c.auth.sessions.resolve(accepted.sessionToken)).actor.type).toBe("anonymous");
    await expect(h.c.auth.mfa.beginTotpEnrolment(accepted.sessionToken)).resolves.toHaveProperty("otpauthUri");
    const [user] = await testDb.db.select().from(adminUsers).where(eq(adminUsers.email, "new.designer@secretlife.test"));
    expect(user?.status).toBe("active");
    expect(await h.auditActions()).toEqual(expect.arrayContaining(["auth.invite.created", "auth.invite.accepted"]));
  });

  it("gives 410 for an expired invite", async () => {
    const token = await invite();
    h.c.ports.clock.advance(INVITE_TTL_MS + 1);
    await expect(h.c.auth.onboarding.acceptInvite(h.rc(), { token, password: NEW_PASSWORD, confirmPassword: NEW_PASSWORD }))
      .rejects.toBeInstanceOf(GoneError);
  });

  it("can't reuse a used invite", async () => {
    const token = await invite();
    await h.c.auth.onboarding.acceptInvite(h.rc(), { token, password: NEW_PASSWORD, confirmPassword: NEW_PASSWORD });
    await expect(h.c.auth.onboarding.acceptInvite(h.rc(), { token, password: NEW_PASSWORD, confirmPassword: NEW_PASSWORD }))
      .rejects.toBeInstanceOf(GoneError);
  });

  it("gives 404 for an unknown token", async () => {
    await expect(h.c.auth.onboarding.acceptInvite(h.rc(), { token: "A".repeat(43), password: NEW_PASSWORD, confirmPassword: NEW_PASSWORD }))
      .rejects.toBeInstanceOf(NotFoundError);
  });

  it("enforces the password policy and keeps the invite usable after a weak password", async () => {
    const token = await invite();
    await expect(h.c.auth.onboarding.acceptInvite(h.rc(), { token, password: "unbelievable", confirmPassword: "unbelievable" }))
      .rejects.toBeInstanceOf(ValidationError);
    await expect(h.c.auth.onboarding.acceptInvite(h.rc(), { token, password: NEW_PASSWORD, confirmPassword: NEW_PASSWORD }))
      .resolves.toHaveProperty("next", "enrol_totp");
  });

  it("stores tokens hashed and keeps the emailed token encrypted in the outbox", async () => {
    const token = await invite();
    const rows = await testDb.db.select().from(adminTokens);
    expect(JSON.stringify(rows)).not.toContain(token);
    expect(JSON.stringify(await h.outboxMessages())).not.toContain(token);
  });

  it("rejects inviting an email that is already staff", async () => {
    await expect(h.c.auth.onboarding.inviteUser(h.adminRc(owner), { email: owner.email, name: "Again", role: "designer" }))
      .rejects.toMatchObject({ status: 409 });
  });
});

describe("password reset", () => {
  it("returns ok for an unknown email and sends nothing", async () => {
    await h.c.auth.onboarding.requestPasswordReset(h.rc(), "nobody@secretlife.test");
    expect((await h.outboxMessages()).filter((m) => m.type === "admin.password_reset")).toHaveLength(0);
    expect(await h.auditActions()).toContain("auth.password.reset_requested");
  });

  it("sends nothing to a disabled account", async () => {
    const disabled = await h.staff({ status: "disabled" });
    await h.c.auth.onboarding.requestPasswordReset(h.rc(), disabled.email);
    expect((await h.outboxMessages()).filter((m) => m.type === "admin.password_reset")).toHaveLength(0);
  });

  it("resets the password and revokes every session", async () => {
    const staff = await h.staff();
    const session = await h.signIn(staff);
    await h.c.auth.onboarding.requestPasswordReset(h.rc(), staff.email);
    const token = await tokenFromOutbox("admin.password_reset");
    await h.c.auth.onboarding.resetPassword(h.rc(), { token, password: NEW_PASSWORD, confirmPassword: NEW_PASSWORD });
    expect((await h.c.auth.sessions.resolve(session)).actor.type).toBe("anonymous");
    await expect(h.c.auth.login.login(h.rc(), { email: staff.email, password: STAFF_PASSWORD })).rejects.toMatchObject({ status: 401 });
    await expect(h.c.auth.login.login(h.rc(), { email: staff.email, password: NEW_PASSWORD })).resolves.toHaveProperty("next", "totp");
    expect(await h.auditActions()).toContain("auth.password.reset");
  });

  it("expires reset links after 30 minutes", async () => {
    const staff = await h.staff();
    await h.c.auth.onboarding.requestPasswordReset(h.rc(), staff.email);
    const token = await tokenFromOutbox("admin.password_reset");
    h.c.ports.clock.advance(RESET_TTL_MS + 1);
    await expect(h.c.auth.onboarding.resetPassword(h.rc(), { token, password: NEW_PASSWORD, confirmPassword: NEW_PASSWORD }))
      .rejects.toBeInstanceOf(GoneError);
  });

  it("limits reset requests per email", async () => {
    const staff = await h.staff();
    for (let i = 0; i < 3; i++) await h.c.auth.onboarding.requestPasswordReset(h.rc(), staff.email);
    await expect(h.c.auth.onboarding.requestPasswordReset(h.rc(), staff.email)).rejects.toMatchObject({ status: 429 });
  });
});

describe("first owner bootstrap", () => {
  it("refuses when an owner already exists", async () => {
    await expect(h.c.auth.onboarding.bootstrapOwner(h.rc({ type: "system", job: "admin:create-owner" }), { email: "x@secretlife.test", name: "X Owner" }))
      .rejects.toMatchObject({ status: 409 });
  });

  it("invites the first owner on an empty database and returns a usable invite token", async () => {
    await testDb.reset();
    const { inviteToken } = await h.c.auth.onboarding.bootstrapOwner(h.rc({ type: "system", job: "admin:create-owner" }), {
      email: "first.owner@secretlife.test", name: "First Owner",
    });
    const accepted = await h.c.auth.onboarding.acceptInvite(h.rc(), { token: inviteToken, password: NEW_PASSWORD, confirmPassword: NEW_PASSWORD });
    expect(accepted.next).toBe("enrol_totp");
    const [user] = await testDb.db.select().from(adminUsers);
    expect(user?.role).toBe("owner");
  });
});
