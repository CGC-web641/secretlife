import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { ACTION_MAX_BYTES, runAction, type ActionDefinition, type ActionRuntime, type SessionCookie } from "@/server/http/action";
import { ADMIN_SESSION_COOKIE, ADMIN_SESSION_COOKIE_CLEAR, ADMIN_SESSION_COOKIE_OPTIONS } from "@/server/http/admin-cookie";
import { ConflictError } from "@/server/lib/errors";
import { createAuthHarness, type AuthHarness } from "@/server/modules/auth/__tests__/auth-harness";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";

const ORIGIN = "http://localhost:3000"; // APP_URL of the test environment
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

function cookieJar(initial?: string): SessionCookie & { value: string | undefined } {
  const jar = {
    value: initial,
    get: () => jar.value,
    set: (token: string) => { jar.value = token; },
    clear: () => { jar.value = undefined; },
  };
  return jar;
}

function runtime(options: { origin?: string | null; cookie?: SessionCookie } = {}): ActionRuntime {
  const headers = new Headers();
  if (options.origin !== null) headers.set("origin", options.origin ?? ORIGIN);
  return {
    headers, cookie: options.cookie ?? cookieJar(), createContainer: () => h.c,
    resolveActor: async (container, raw) => (await container.auth.sessions.resolve(raw)).actor,
  };
}

function form(entries: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) data.append(key, value);
  return data;
}

const Echo = z.object({ name: z.string().max(100) }).strict();

function definition(auth: "public" | "staff", handler = vi.fn(async (_ctx, input: { name: string }) => input.name)): ActionDefinition<typeof Echo, string> {
  return { name: "test.echo", schema: Echo, auth, handler };
}

describe("runAction (server action contract)", () => {
  it("runs the handler with the parsed input and returns { ok: true }", async () => {
    await expect(runAction(runtime(), definition("public"), form({ name: "Amma" }))).resolves.toEqual({ ok: true, data: "Amma" });
  });

  it("rejects a cross-origin request before doing any work", async () => {
    const def = definition("public");
    const result = await runAction(runtime({ origin: "https://evil.example" }), def, form({ name: "x" }));
    expect(result).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    expect(def.handler).not.toHaveBeenCalled();
  });

  it("rejects a request without Origin or a same-origin fetch marker", async () => {
    const result = await runAction(runtime({ origin: null }), definition("public"), form({ name: "x" }));
    expect(result).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
  });

  it("rejects a body over the size limit", async () => {
    const def = definition("public");
    const result = await runAction(runtime(), def, form({ name: "x".repeat(ACTION_MAX_BYTES) }));
    expect(result).toMatchObject({ ok: false, error: { code: "VALIDATION", message: "The request is too large." } });
    expect(def.handler).not.toHaveBeenCalled();
  });

  it("rejects unknown keys (strict schema) with field errors", async () => {
    const result = await runAction(runtime(), definition("public"), form({ name: "x", role: "owner" }));
    expect(result).toMatchObject({ ok: false, error: { code: "VALIDATION" } });
  });

  it("ignores Next's internal $ACTION_ fields but refuses files and repeated keys", async () => {
    const withInternal = form({ name: "ok", $ACTION_ID_abc: "" });
    await expect(runAction(runtime(), definition("public"), withInternal)).resolves.toMatchObject({ ok: true });
    const withFile = form({ name: "x" });
    withFile.append("photo", new Blob(["x"]), "photo.jpg");
    await expect(runAction(runtime(), definition("public"), withFile)).resolves.toMatchObject({ ok: false, error: { code: "VALIDATION" } });
    const repeated = form({ name: "a" });
    repeated.append("name", "b");
    await expect(runAction(runtime(), definition("public"), repeated)).resolves.toMatchObject({ ok: false, error: { code: "VALIDATION" } });
  });

  it("requires an MFA-verified staff session for staff actions", async () => {
    const def = definition("staff");
    await expect(runAction(runtime(), def, form({ name: "x" }))).resolves.toMatchObject({ ok: false, error: { code: "UNAUTHORIZED" } });
    const staff = await h.staff();
    const { sessionToken: partial } = await h.c.auth.login.login(h.rc(), { email: staff.email, password: staff.password });
    await expect(runAction(runtime({ cookie: cookieJar(partial) }), def, form({ name: "x" }))).resolves.toMatchObject({ ok: false, error: { code: "UNAUTHORIZED" } });
    expect(def.handler).not.toHaveBeenCalled();
  });

  it("gives staff actions the actor from the session cookie", async () => {
    const staff = await h.staff({ role: "owner" });
    const cookie = cookieJar(await h.signIn(staff));
    const def: ActionDefinition<typeof Echo, unknown> = { name: "test.who", schema: Echo, auth: "staff", handler: async ({ rc }) => rc.actor };
    await expect(runAction(runtime({ cookie }), def, form({ name: "x" }))).resolves.toEqual({ ok: true, data: { type: "admin", id: staff.id, role: "owner" } });
  });

  it("maps expected errors to { ok: false } and never throws", async () => {
    const def = definition("public", vi.fn(async () => { throw new ConflictError("Already done."); }));
    await expect(runAction(runtime(), def, form({ name: "x" }))).resolves.toEqual({ ok: false, error: { code: "CONFLICT", message: "Already done." } });
  });

  it("hides unexpected errors behind a generic message and logs them once", async () => {
    const def = definition("public", vi.fn(async () => { throw new Error("db password is hunter2"); }));
    const result = await runAction(runtime(), def, form({ name: "x" }));
    expect(result).toMatchObject({ ok: false, error: { code: "INTERNAL" } });
    expect(JSON.stringify(result)).not.toContain("hunter2");
    expect(h.c.ports.log.entries.filter((e) => e.event === "action.failed")).toHaveLength(1);
  });

  it("disposes the container after the action", async () => {
    const dispose = vi.spyOn(h.c, "dispose");
    await runAction(runtime(), definition("public"), form({ name: "x" }));
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it("purges the cache tags a write declares, only when it succeeds", async () => {
    await runAction(runtime(), { ...definition("public"), invalidates: ["dashboard"] }, form({ name: "x" }));
    expect(h.c.ports.cache.all().tags).toEqual(["dashboard"]);
    h.c.ports.cache.clear();
    await runAction(runtime(), { ...definition("public", vi.fn(async () => { throw new ConflictError("No."); })), invalidates: ["dashboard"] }, form({ name: "x" }));
    expect(h.c.ports.cache.calls).toHaveLength(0);
  });

  it("accepts plain objects (actions called without a form) under the same limits", async () => {
    await expect(runAction(runtime(), definition("public"), { name: "Amma" })).resolves.toEqual({ ok: true, data: "Amma" });
    await expect(runAction(runtime(), definition("public"), { name: "x".repeat(ACTION_MAX_BYTES) })).resolves.toMatchObject({ ok: false });
  });
});

describe("staff session cookie", () => {
  it("is __Host-, HttpOnly, Secure, SameSite=Strict, Path=/ and cleared with the same attributes", () => {
    expect(ADMIN_SESSION_COOKIE).toBe("__Host-sl_session");
    expect(ADMIN_SESSION_COOKIE_OPTIONS).toMatchObject({ httpOnly: true, secure: true, sameSite: "strict", path: "/" });
    expect(ADMIN_SESSION_COOKIE_CLEAR).toEqual({ ...ADMIN_SESSION_COOKIE_OPTIONS, maxAge: 0 });
  });
});
