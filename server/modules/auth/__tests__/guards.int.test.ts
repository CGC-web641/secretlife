import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { CustomerId } from "@/server/domain/ids";
import { ForbiddenError, UnauthorizedError } from "@/server/lib/errors";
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

describe("AdminGuard", () => {
  it("gives 401 with no session", async () => {
    await expect(h.c.auth.guard.requireRole(h.rc(), "owner")).rejects.toBeInstanceOf(UnauthorizedError);
    expect(() => h.c.auth.guard.requireAdmin(h.rc())).toThrow(UnauthorizedError);
  });

  it("gives 401 for a session that hasn't passed MFA", async () => {
    const staff = await h.staff({ role: "owner" });
    const { sessionToken } = await h.c.auth.login.login(h.rc(), { email: staff.email, password: staff.password });
    const { actor } = await h.c.auth.sessions.resolve(sessionToken);
    await expect(h.c.auth.guard.requireRole(h.rc(actor), "owner")).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it("gives 401 for customers and other non-staff actors", async () => {
    const actors = [
      { type: "customer", id: "7c9e6679-7425-40de-944b-e07fc1f90ae7" as CustomerId, verified: true },
      { type: "system", job: "x" },
      { type: "payhere" },
    ] as const;
    for (const actor of actors) await expect(h.c.auth.guard.requireRole(h.rc(actor), "owner", "designer")).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it("gives 403 for the wrong role and audits it", async () => {
    const designer = await h.staff({ role: "designer" });
    await expect(h.c.auth.guard.requireRole(h.adminRc(designer), "owner")).rejects.toBeInstanceOf(ForbiddenError);
    expect(await h.auditActions()).toEqual(["authz.denied"]);
  });

  it("passes for the right role and returns the actor", async () => {
    const designer = await h.staff({ role: "designer" });
    await expect(h.c.auth.guard.requireRole(h.adminRc(designer), "owner", "designer")).resolves.toMatchObject({ id: designer.id, role: "designer" });
    expect(h.c.auth.guard.requireAdmin(h.adminRc(designer))).toMatchObject({ type: "admin" });
  });
});
