import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cspReports, outbox } from "@/server/db/schema";
import { CSP_REPORT_MAX_BYTES } from "@/server/http/csp-report-route";
import { createTestContainer, type TestContainer } from "@/tests/setup/test-container";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";

// Prompt 15: POST /api/csp-report.

let testDb: TestDb;
let c: TestContainer;

vi.mock("@/server/container", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/container")>()),
  createRequestContainer: () => c,
}));

const route = await import("@/app/api/csp-report/route");
const URL = "https://secretlife.lk/api/csp-report";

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

const post = (body: string, contentType: string, headers: Record<string, string> = {}) =>
  route.POST(new Request(URL, { method: "POST", body, headers: { "content-type": contentType, ...headers } }), undefined);

const legacy = JSON.stringify({ "csp-report": { "violated-directive": "script-src-elem", "blocked-uri": "https://cdn.evil.example/x.js", "document-uri": "https://secretlife.lk/checkout" } });
const reporting = JSON.stringify([{ type: "csp-violation", body: { effectiveDirective: "img-src", blockedURL: "https://img.example/a.png", documentURL: "https://secretlife.lk/" } }]);

describe("POST /api/csp-report", () => {
  it("accepts the legacy format and answers 204", async () => {
    const response = await post(legacy, "application/csp-report");
    expect(response.status).toBe(204);
    expect(await testDb.db.select().from(cspReports)).toHaveLength(1);
  });

  it("accepts the Reporting API format", async () => {
    expect((await post(reporting, "application/reports+json")).status).toBe(204);
    expect((await testDb.db.select().from(cspReports))[0]).toMatchObject({ directive: "img-src" });
  });

  it("deduplicates and alerts once per new directive", async () => {
    for (let i = 0; i < 3; i++) await post(legacy, "application/csp-report");
    expect((await testDb.db.select().from(cspReports))[0]?.count).toBe(3);
    expect(await testDb.db.select().from(outbox)).toHaveLength(1);
  });

  it("refuses a body over 8 KiB with 413, whatever Content-Length says", async () => {
    const big = JSON.stringify({ "csp-report": { "blocked-uri": "x".repeat(CSP_REPORT_MAX_BYTES) } });
    expect((await post(big, "application/csp-report")).status).toBe(413);
    expect((await post(big, "application/csp-report", { "content-length": "10" })).status).toBe(413);
  });

  it("refuses other content types with 415 and bad JSON with 400", async () => {
    expect((await post(legacy, "text/plain")).status).toBe(415);
    expect((await post("{not json", "application/csp-report")).status).toBe(400);
  });

  it("ignores well-formed JSON that isn't a report", async () => {
    expect((await post(JSON.stringify({ hello: "world" }), "application/json")).status).toBe(204);
    expect(await testDb.db.select().from(cspReports)).toHaveLength(0);
  });

  it("has its own edge budget (report) and answers 429 past it", async () => {
    c.ports.edgeLimiter.denyAll();
    expect((await post(legacy, "application/csp-report")).status).toBe(429);
    expect(c.ports.edgeLimiter.calls.map((call) => call.group)).toEqual(["report"]);
  });

  it.each(["GET", "PUT", "PATCH", "DELETE"] as const)("answers 405 to %s", (method) => {
    expect(route[method]().status).toBe(405);
  });
});
