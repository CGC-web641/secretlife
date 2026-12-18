import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestContainer, type TestContainer } from "@/tests/setup/test-container";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";

let testDb: TestDb;
let container: TestContainer;

// Boundary: swap the per-request container for one wired with fakes and PGlite.
vi.mock("@/server/container", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/container")>()),
  createRequestContainer: () => container,
}));

const { GET } = await import("@/app/api/health/route");

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  container = createTestContainer(testDb.db);
});

describe("GET /api/health", () => {
  it("returns 200 with the report, uncached", async () => {
    const response = await GET(new Request("https://secretlife.lk/api/health"), {});
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    await expect(response.json()).resolves.toMatchObject({ status: "ok", checks: { database: "ok" } });
  });

  it("is rate limited at the edge (api) before the database check, counted rather than logged", async () => {
    container.ports.edgeLimiter.denyAll();
    const response = await GET(new Request("https://secretlife.lk/api/health"), {});
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("60");
    expect(container.ports.edgeLimiter.calls).toEqual([{ group: "api", key: "203.0.113.10" }]);
    expect(container.ports.log.entries).toHaveLength(0);
    expect(container.ports.securityCounters.takeDue(Number.MAX_SAFE_INTEGER)).toEqual({ rate_limited: 1 });
  });
});
