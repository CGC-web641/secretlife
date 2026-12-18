import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NotFoundError } from "@/server/lib/errors";
import { handleRoute } from "@/server/http/handle-route";
import { jsonResponse } from "@/server/lib/http";
import { createTestContainer, type TestContainer } from "@/tests/setup/test-container";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";

let testDb: TestDb;
let c: TestContainer;

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  c = createTestContainer(testDb.db);
});

const request = (): Request => new Request("https://secretlife.lk/api/order/secret-token-in-path");

describe("handleRoute", () => {
  it("returns the handler's response with the request id", async () => {
    const GET = handleRoute({ name: "test", edge: "api", createContainer: () => c }, async () => jsonResponse({ hello: "world" }));
    const response = await GET(request(), {});
    expect(response.status).toBe(200);
    expect(response.headers.get("X-Request-Id")).toBe(c.rc.requestId);
    await expect(response.json()).resolves.toEqual({ hello: "world" });
  });

  it("works with responses whose headers are immutable", async () => {
    const GET = handleRoute({ name: "test", edge: "api", createContainer: () => c }, async () => Response.redirect("https://secretlife.lk/", 303));
    const response = await GET(request(), {});
    expect(response.status).toBe(303);
    expect(response.headers.get("X-Request-Id")).toBe(c.rc.requestId);
  });

  it("maps expected errors and logs them at info without the path", async () => {
    const GET = handleRoute({ name: "order-status", edge: "api", createContainer: () => c }, async () => {
      throw new NotFoundError();
    });
    const response = await GET(request(), {});
    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({
      error: { code: "NOT_FOUND", message: expect.any(String), requestId: c.rc.requestId },
    });
    expect(c.ports.log.entries).toMatchObject([{ level: "info", event: "http.request_rejected", fields: { route: "order-status" } }]);
    expect(JSON.stringify(c.ports.log.entries)).not.toContain("secret-token-in-path");
  });

  it("hides unexpected errors behind a 500 and logs them at error", async () => {
    const GET = handleRoute({ name: "test", edge: "api", createContainer: () => c }, async () => {
      throw new Error("db password wrong");
    });
    const response = await GET(request(), {});
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("password");
    expect(c.ports.log.entries[0]?.level).toBe("error");
  });

  it("returns 500 with a fallback request id when the container can't be built", async () => {
    const lines = vi.spyOn(console, "log").mockImplementation(() => {});
    const GET = handleRoute({ name: "test", edge: "api", createContainer: () => {
      throw new Error("Invalid configuration: DATABASE_URL is required");
    } }, async () => jsonResponse({}));
    const response = await GET(request(), {});
    expect(response.status).toBe(500);
    expect(response.headers.get("X-Request-Id")).toBe("unavailable");
    expect(lines).toHaveBeenCalledOnce();
  });

  it("disposes the container after the response is built, even on errors", async () => {
    const dispose = vi.fn(async () => {});
    const container = { ...c, dispose };
    await handleRoute({ name: "ok", edge: "api", createContainer: () => container }, async () => jsonResponse({}))(request(), {});
    await handleRoute({ name: "fail", edge: "api", createContainer: () => container }, async () => {
      throw new NotFoundError();
    })(request(), {});
    expect(dispose).toHaveBeenCalledTimes(2);
  });

  it("rate limits through the shared limiter", async () => {
    const GET = handleRoute({ name: "limited", edge: "api", createContainer: () => c }, async (_req, container) => {
      await container.enforceRateLimit("test:ip", { limit: 1, windowSeconds: 60 });
      return jsonResponse({});
    });
    expect((await GET(request(), {})).status).toBe(200);
    const blocked = await GET(request(), {});
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("Retry-After")).not.toBeNull();
  });
});
