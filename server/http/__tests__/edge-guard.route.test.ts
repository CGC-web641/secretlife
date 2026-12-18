import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { FakeEdgeLimiter } from "@/server/adapters/edge-limit/fake";
import { runAction, type ActionDefinition, type ActionRuntime } from "@/server/http/action";
import { createTestContainer, type TestContainer } from "@/tests/setup/test-container";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";

// Prompt 17: every server action passes the edge limiter first (guide §10.2).

const ORIGIN = "http://localhost:3000";
let testDb: TestDb;
let c: TestContainer;
let limiter: FakeEdgeLimiter;

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  limiter = new FakeEdgeLimiter();
  c = createTestContainer(testDb.db, { edgeLimiter: limiter });
});

const Echo = z.object({ name: z.string().max(20) }).strict();

function runtime(overrides: Partial<ActionRuntime> = {}): ActionRuntime & { resolveActor: ReturnType<typeof vi.fn> } {
  return {
    headers: new Headers({ origin: ORIGIN }),
    cookie: { get: () => "some-session", set: () => undefined, clear: () => undefined },
    createContainer: () => c,
    resolveActor: vi.fn(async () => ({ type: "anonymous" as const })),
    ...overrides,
  } as ActionRuntime & { resolveActor: ReturnType<typeof vi.fn> };
}

const echo = (extra: Partial<ActionDefinition<typeof Echo, string>> = {}): ActionDefinition<typeof Echo, string> => ({
  name: "test.echo", schema: Echo, auth: "public", handler: async (_ctx, input) => input.name, ...extra,
});

describe("edge guard in runAction", () => {
  it("charges the api budget by default, keyed by the client IP", async () => {
    await runAction(runtime(), echo(), { name: "a" });
    expect(limiter.calls).toEqual([{ group: "api", key: "203.0.113.10" }]);
  });

  it.each(["auth", "write"] as const)("charges the %s budget when the action asks for it", async (edge) => {
    await runAction(runtime(), echo({ edge }), { name: "a" });
    expect(limiter.calls.map((call) => call.group)).toEqual([edge]);
  });

  it("answers RATE_LIMITED past the budget (auth: 10 a minute)", async () => {
    const results = [];
    for (let i = 0; i < 11; i++) results.push(await runAction(runtime(), echo({ edge: "auth" }), { name: "a" }));
    expect(results.slice(0, 10).every((r) => r.ok)).toBe(true);
    expect(results[10]).toMatchObject({ ok: false, error: { code: "RATE_LIMITED" } });
  });

  it("rejects before the origin check, the session lookup and the handler", async () => {
    limiter.denyAll();
    const handler = vi.fn(async () => "never");
    const r = runtime({ headers: new Headers({ origin: "https://evil.example" }) });
    await expect(runAction(r, echo({ handler }), { name: "a" })).resolves.toMatchObject({ ok: false, error: { code: "RATE_LIMITED" } });
    expect(r.resolveActor).not.toHaveBeenCalled();
    expect(handler).not.toHaveBeenCalled();
  });

  it("counts rejections instead of logging them, and flushes the count after the response", async () => {
    limiter.denyAll();
    const scheduled: (() => Promise<void>)[] = [];
    await runAction(runtime({ afterResponse: (work) => scheduled.push(work) }), echo(), { name: "a" });
    expect(c.ports.log.entries.filter((e) => e.event === "action.rejected")).toHaveLength(0);
    expect(scheduled).toHaveLength(1);
  });

  it("still logs other rejections", async () => {
    await runAction(runtime(), echo(), { name: "x".repeat(30) });
    expect(c.ports.log.entries.filter((e) => e.event === "action.rejected")).toHaveLength(1);
  });
});
