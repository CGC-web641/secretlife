import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { parseEnv } from "@/server/config/env";
import type { Container } from "@/server/container";
import { jobRuns } from "@/server/db/schema";
import { createTestContainer, TEST_AUTH_ENCRYPTION_KEY, TEST_AUTH_SECRET, type TestContainer } from "@/tests/setup/test-container";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";

// Prompt 12: POST /api/cron/[job], the VPS fallback for cron triggers.

let testDb: TestDb;
let current: Container;
let c: TestContainer;
const SECRET = "cron-secret-for-tests-0123456789abcdef";

vi.mock("@/server/container", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/container")>()),
  createRequestContainer: () => current,
}));

const route = await import("@/app/api/cron/[job]/route");

/** The test container with its env swapped (CRON_SECRET, CRON_HTTP_ENABLED). */
function withEnv(overrides: Record<string, string>): Container {
  const env = parseEnv({ APP_ENV: "test", AUTH_ENCRYPTION_KEY: TEST_AUTH_ENCRYPTION_KEY, AUTH_SECRET: TEST_AUTH_SECRET, ...overrides });
  return Object.defineProperties(Object.create(Object.getPrototypeOf(c)) as object, { ...Object.getOwnPropertyDescriptors(c), env: { value: env } }) as Container;
}

const post = (job: string, headers: Record<string, string> = {}) =>
  route.POST(new Request(`http://localhost:3000/api/cron/${job}`, { method: "POST", headers }), { params: Promise.resolve({ job }) });
const bearer = (secret = SECRET) => ({ authorization: `Bearer ${secret}` });

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  c = createTestContainer(testDb.db);
  current = withEnv({ CRON_SECRET: SECRET, CRON_HTTP_ENABLED: "true" });
});

describe("POST /api/cron/[job]", () => {
  it("runs the job for a valid bearer and answers with its result", async () => {
    const response = await post("deadline-alerts", bearer());
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ job: "deadline-alerts", status: "succeeded", stats: { orders: 0, queued: false }, error: null });
    expect((await testDb.db.select().from(jobRuns))[0]).toMatchObject({ job: "deadline-alerts", status: "succeeded" });
  });

  it.each([
    ["no Authorization header", {}],
    ["a wrong secret", bearer("cron-secret-for-tests-0123456789abcdeX")],
    ["a shorter secret", bearer("cron")],
    ["another scheme", { authorization: `Basic ${SECRET}` }],
  ])("answers 401 with %s, and runs nothing", async (_name, headers) => {
    const response = await post("deadline-alerts", headers);
    expect(response.status).toBe(401);
    expect(await testDb.db.select().from(jobRuns)).toHaveLength(0);
  });

  it("answers 401 when no CRON_SECRET is configured, whatever is sent", async () => {
    current = withEnv({ CRON_HTTP_ENABLED: "true" });
    expect((await post("outbox", { authorization: "Bearer " })).status).toBe(401);
  });

  it("answers 404 while the fallback is disabled, even with the right secret", async () => {
    current = withEnv({ CRON_SECRET: SECRET });
    expect((await post("outbox", bearer())).status).toBe(404);
    expect(await testDb.db.select().from(jobRuns)).toHaveLength(0);
  });

  it("answers 404 for an unknown job", async () => {
    expect((await post("drop-everything", bearer())).status).toBe(404);
  });

  it("is never rate limited: the bearer secret guards it and cron callers must not be throttled (guide §10.1)", async () => {
    c.ports.edgeLimiter.denyAll();
    const headers = { ...bearer("wrong-wrong-wrong-wrong-wrong-wrong-00"), "cf-connecting-ip": "203.0.113.9" };
    const statuses: number[] = [];
    for (let i = 0; i < 40; i++) statuses.push((await post("outbox", headers)).status);
    expect(statuses.every((s) => s === 401)).toBe(true);
    expect(c.ports.edgeLimiter.calls).toHaveLength(0);
  });

  it.each(["GET", "PUT", "PATCH", "DELETE"] as const)("answers 405 to %s", (method) => {
    const response = route[method]();
    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("POST");
  });
});
