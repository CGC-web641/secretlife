import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { adminUsers, auditLog } from "@/server/db/schema";
import { ConflictError, ForbiddenError } from "@/server/lib/errors";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { createAuthHarness, type AuthHarness, type Staff } from "./auth-harness";

let testDb: TestDb;
let h: AuthHarness;
let owner: Staff;
let designer: Staff;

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
  designer = await h.staff({ role: "designer" });
});

describe("staff management (owner only)", () => {
  it("lets the owner invite, change roles and disable users", async () => {
    const rc = h.adminRc(owner);
    const { userId } = await h.c.auth.onboarding.inviteUser(rc, { email: "helper@secretlife.test", name: "Helper", role: "designer" });
    await h.c.auth.directory.changeRole(rc, { userId: designer.id, role: "owner" });
    await h.c.auth.directory.disableUser(rc, userId);
    const users = await h.c.auth.directory.listUsers(rc);
    expect(users.find((u) => u.id === designer.id)?.role).toBe("owner");
    expect(users.find((u) => u.id === userId)?.status).toBe("disabled");
    expect(await h.auditActions()).toEqual(expect.arrayContaining(["auth.user.role_changed", "auth.user.disabled"]));
  });

  it("gives designers 403 on every user-management call, and audits authz.denied", async () => {
    const rc = h.adminRc(designer);
    await expect(h.c.auth.directory.listUsers(rc)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(h.c.auth.directory.changeRole(rc, { userId: owner.id, role: "designer" })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(h.c.auth.directory.disableUser(rc, owner.id)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(h.c.auth.onboarding.inviteUser(rc, { email: "x@secretlife.test", name: "Xavier", role: "owner" })).rejects.toBeInstanceOf(ForbiddenError);
    const denied = await testDb.db.select().from(auditLog).where(eq(auditLog.action, "authz.denied"));
    expect(denied).toHaveLength(4);
    expect(denied[0]).toMatchObject({ actorType: "admin", actorId: designer.id });
  });

  it("won't demote or disable the last active owner", async () => {
    const rc = h.adminRc(owner);
    await expect(h.c.auth.directory.changeRole(rc, { userId: owner.id, role: "designer" })).rejects.toBeInstanceOf(ConflictError);
    await expect(h.c.auth.directory.disableUser(rc, owner.id)).rejects.toBeInstanceOf(ConflictError);
    const [row] = await testDb.db.select().from(adminUsers).where(eq(adminUsers.id, owner.id));
    expect(row).toMatchObject({ role: "owner", status: "active" });
  });

  it("allows demoting an owner when another active owner remains", async () => {
    const second = await h.staff({ role: "owner" });
    await h.c.auth.directory.changeRole(h.adminRc(owner), { userId: second.id, role: "designer" });
    await expect(h.c.auth.directory.changeRole(h.adminRc(owner), { userId: owner.id, role: "designer" })).rejects.toBeInstanceOf(ConflictError);
  });

  it("signs a user out everywhere when their role changes", async () => {
    const session = await h.signIn(designer);
    await h.c.auth.directory.changeRole(h.adminRc(owner), { userId: designer.id, role: "owner" });
    expect((await h.c.auth.sessions.resolve(session)).actor.type).toBe("anonymous");
    const fresh = await h.signIn({ ...designer, role: "owner" });
    expect((await h.c.auth.sessions.resolve(fresh)).actor).toMatchObject({ role: "owner" });
  });

  it("signs a disabled user out everywhere", async () => {
    const session = await h.signIn(designer);
    await h.c.auth.directory.disableUser(h.adminRc(owner), designer.id);
    expect((await h.c.auth.sessions.resolve(session)).actor.type).toBe("anonymous");
  });

  it("gives 404 for an unknown user, and changing to the same role does nothing", async () => {
    await expect(h.c.auth.directory.disableUser(h.adminRc(owner), "00000000-0000-4000-8000-000000000000")).rejects.toMatchObject({ status: 404 });
    await h.c.auth.directory.changeRole(h.adminRc(owner), { userId: designer.id, role: "designer" });
    await h.c.auth.directory.disableUser(h.adminRc(owner), designer.id);
    await h.c.auth.directory.disableUser(h.adminRc(owner), designer.id);
    expect((await h.auditActions()).filter((a) => a.startsWith("auth.user."))).toEqual(["auth.user.disabled"]);
  });
});
