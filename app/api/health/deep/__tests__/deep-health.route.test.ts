import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { parseEnv } from "@/server/config/env";
import type { Container } from "@/server/container";
import { createTestContainer, TEST_AUTH_ENCRYPTION_KEY, TEST_AUTH_SECRET, type TestContainer } from "@/tests/setup/test-container";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";

// Prompt 15 task 8: GET /api/health/deep for an external uptime monitor.

let testDb: TestDb;
let c: TestContainer;
let current: Container;
const SECRET = "deep-health-secret-for-tests-0123456789";

vi.mock("@/server/container", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/container")>()),
  createRequestContainer: () => current,
}));

const { GET } = await import("@/app/api/health/deep/route");

/** The test container with CRON_SECRET set. */
function withSecret(container: TestContainer): Container {
  const env = parseEnv({ APP_ENV: "test", AUTH_ENCRYPTION_KEY: TEST_AUTH_ENCRYPTION_KEY, AUTH_SECRET: TEST_AUTH_SECRET, CRON_SECRET: SECRET });
  return Object.defineProperties(Object.create(Object.getPrototypeOf(container)) as object, { ...Object.getOwnPropertyDescriptors(container), env: { value: env } }) as Container;
}

const get = (authorization?: string) =>
  GET(new Request("https://secretlife.lk/api/health/deep", { headers: authorization ? { authorization } : {} }), {});

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  c = createTestContainer(testDb.db);
  current = withSecret(c);
});

describe("GET /api/health/deep", () => {
  it.each([undefined, "Bearer wrong-secret-wrong-secret-000000", SECRET, `Basic ${SECRET}`])("answers 401 without the bearer secret (%s)", async (authorization) => {
    const response = await get(authorization);
    expect(response.status).toBe(401);
    expect(JSON.stringify(await response.json())).not.toContain("database");
  });

  it("answers 200 with the database and storage up", async () => {
    const response = await get(`Bearer ${SECRET}`);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    await expect(response.json()).resolves.toMatchObject({ status: "ok", checks: { database: "ok", storage: "ok" } });
  });

  it("answers 503 when storage fails, without the error", async () => {
    vi.spyOn(c.ports.storage, "head").mockRejectedValue(new Error("R2 timeout at bucket secretlife-private"));
    const response = await get(`Bearer ${SECRET}`);
    expect(response.status).toBe(503);
    const body = JSON.stringify(await response.json());
    expect(body).toContain('"storage":"unavailable"');
    expect(body).not.toContain("secretlife-private");
  });

  it("answers 401 to everyone when no secret is configured", async () => {
    current = c;
    expect((await get(`Bearer ${SECRET}`)).status).toBe(401);
  });
});
