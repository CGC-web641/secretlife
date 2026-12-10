import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { adminSessions, adminUsers } from "@/server/db/schema";
import { sha256Hex } from "@/server/lib/crypto";
import { SESSION_ABSOLUTE_MS } from "@/server/modules/auth";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { createAuthHarness, type AuthHarness } from "./auth-harness";

const MINUTE = 60_000;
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

async function resolvedActorType(token: string | undefined): Promise<string> {
  return (await h.c.auth.sessions.resolve(token)).actor.type;
}

describe("staff sessions", () => {
  it("creates a session the cookie resolves to, with the staff identity", async () => {
    const staff = await h.staff({ role: "owner" });
    const token = await h.signIn(staff);
    const resolved = await h.c.auth.sessions.resolve(token);
    expect(resolved.actor).toEqual({ type: "admin", id: staff.id, role: "owner" });
    expect(resolved.identity?.email).toBe(staff.email);
  });

  it("touches last_seen_at at most once a minute", async () => {
    const token = await h.signIn(await h.staff());
    const lastSeen = async (): Promise<number> => {
      const [row] = await testDb.db.select().from(adminSessions).where(eq(adminSessions.idHash, await sha256Hex(token)));
      return row?.lastSeenAt.getTime() ?? 0;
    };
    const first = await lastSeen();
    h.c.ports.clock.advance(20_000); // signIn already moved 30 s: 50 s since creation.
    await h.c.auth.sessions.resolve(token);
    expect(await lastSeen()).toBe(first);
    h.c.ports.clock.advance(15_000);
    await h.c.auth.sessions.resolve(token);
    expect(await lastSeen()).toBe(h.c.ports.clock.now().getTime());
  });

  it("expires after 30 minutes idle", async () => {
    const token = await h.signIn(await h.staff());
    h.c.ports.clock.advance(29 * MINUTE);
    expect(await resolvedActorType(token)).toBe("admin");
    h.c.ports.clock.advance(31 * MINUTE);
    expect(await resolvedActorType(token)).toBe("anonymous");
  });

  it("expires after 8 hours even when active", async () => {
    const token = await h.signIn(await h.staff());
    for (let elapsed = 0; elapsed < SESSION_ABSOLUTE_MS - 20 * MINUTE; elapsed += 20 * MINUTE) {
      h.c.ports.clock.advance(20 * MINUTE);
      expect(await resolvedActorType(token)).toBe("admin");
    }
    h.c.ports.clock.advance(20 * MINUTE);
    expect(await resolvedActorType(token)).toBe("anonymous");
  });

  it("rejects a revoked session", async () => {
    const token = await h.signIn(await h.staff());
    await h.c.auth.sessions.logout(h.rc(), token);
    expect(await resolvedActorType(token)).toBe("anonymous");
  });

  it("rotates the id on MFA: the password-only cookie stops working", async () => {
    const staff = await h.staff();
    const { sessionToken: partial } = await h.c.auth.login.login(h.rc(), { email: staff.email, password: staff.password });
    const full = await h.c.auth.mfa.verifyTotp(h.rc(), partial, h.totpNow(staff));
    expect(full).not.toBe(partial);
    const [old] = await testDb.db.select().from(adminSessions).where(eq(adminSessions.idHash, await sha256Hex(partial)));
    expect(old?.revokedAt).not.toBeNull();
    expect(await resolvedActorType(full)).toBe("admin");
  });

  it("stores only the hash of the session id", async () => {
    const token = await h.signIn(await h.staff());
    const rows = await testDb.db.select().from(adminSessions);
    expect(JSON.stringify(rows)).not.toContain(token);
    expect(rows.map((row) => row.idHash)).toContain(await sha256Hex(token));
  });

  it("treats unknown, malformed and empty cookies as signed out", async () => {
    expect(await resolvedActorType(undefined)).toBe("anonymous");
    expect(await resolvedActorType("")).toBe("anonymous");
    expect(await resolvedActorType("not a token")).toBe("anonymous");
    expect(await resolvedActorType("A".repeat(43))).toBe("anonymous");
  });

  it("ends sessions of a staff member who is disabled", async () => {
    const owner = await h.staff({ role: "owner" });
    await h.staff({ role: "owner" });
    const token = await h.signIn(owner);
    await testDb.db.update(adminUsers).set({ status: "disabled" }).where(eq(adminUsers.id, owner.id));
    expect(await resolvedActorType(token)).toBe("anonymous");
  });

  it("lists only the staff member's own live sessions and marks the current one", async () => {
    const staff = await h.staff();
    const other = await h.staff();
    const first = await h.signIn(staff);
    const second = await h.signIn(staff);
    await h.signIn(other);
    const list = await h.c.auth.sessions.listSessions(h.adminRc(staff), second);
    expect(list).toHaveLength(2);
    expect(list.filter((s) => s.current)).toHaveLength(1);
    await h.c.auth.sessions.revokeSession(h.adminRc(staff), list.find((s) => !s.current)?.id ?? "");
    expect(await resolvedActorType(first)).toBe("anonymous");
    expect(await resolvedActorType(second)).toBe("admin");
  });

  it("can't revoke someone else's session", async () => {
    const staff = await h.staff();
    const other = await h.staff();
    const otherToken = await h.signIn(other);
    const [otherSession] = await h.c.auth.sessions.listSessions(h.adminRc(other), otherToken);
    await expect(h.c.auth.sessions.revokeSession(h.adminRc(staff), otherSession?.id ?? "")).rejects.toMatchObject({ status: 404 });
    expect(await resolvedActorType(otherToken)).toBe("admin");
  });

  it("signs out everywhere with logoutAll", async () => {
    const staff = await h.staff();
    const a = await h.signIn(staff);
    const b = await h.signIn(staff);
    await h.c.auth.sessions.logoutAll(h.adminRc(staff));
    expect(await resolvedActorType(a)).toBe("anonymous");
    expect(await resolvedActorType(b)).toBe("anonymous");
    expect(await h.auditActions()).toContain("auth.logout");
  });
});
