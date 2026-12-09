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

  it("is rate limited per client", async () => {
    let last = 200;
    for (let i = 0; i < 61; i++) last = (await GET(new Request("https://secretlife.lk/api/health"), {})).status;
    expect(last).toBe(429);
  });
});
