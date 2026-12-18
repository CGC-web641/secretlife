import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { CUSTOMER_SESSION_COOKIE } from "@/server/http/customer-cookie";
import { createCustomerHarness, type CustomerHarness } from "@/server/modules/customers/__tests__/customer-harness";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";

let testDb: TestDb;
let h: CustomerHarness;

// Boundary: swap the per-request container for one wired with fakes and PGlite.
vi.mock("@/server/container", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/container")>()),
  createRequestContainer: () => h.c,
}));

const { GET } = await import("@/app/api/account/me/route");

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  h = createCustomerHarness(testDb.db);
});

const request = (cookie?: string) =>
  new Request("https://secretlife.lk/api/account/me", cookie ? { headers: { cookie } } : {});

describe("GET /api/account/me", () => {
  it("says signed out without a cookie, uncached", async () => {
    const response = await GET(request(), {});
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    await expect(response.json()).resolves.toEqual({ signedIn: false });
  });

  it("returns only the first name for a customer session", async () => {
    const customer = await h.customer();
    const token = await h.signIn(customer);
    const response = await GET(request(`theme=light; ${CUSTOMER_SESSION_COOKIE}=${token}`), {});
    const body: unknown = await response.json();
    expect(body).toEqual({ signedIn: true, firstName: expect.any(String) });
    expect(JSON.stringify(body)).not.toContain(customer.email);
  });

  it("ignores the staff cookie and unknown tokens", async () => {
    const customer = await h.customer();
    const token = await h.signIn(customer);
    await expect((await GET(request(`__Host-sl_session=${token}`), {})).json()).resolves.toEqual({ signedIn: false });
    await expect((await GET(request(`${CUSTOMER_SESSION_COOKIE}=not-a-token`), {})).json()).resolves.toEqual({ signedIn: false });
  });

  it("is rate limited at the edge (api) before the session lookup", async () => {
    h.c.ports.edgeLimiter.denyAll();
    expect((await GET(request(), {})).status).toBe(429);
    expect(h.c.ports.edgeLimiter.calls.map((call) => call.group)).toEqual(["api"]);
  });
});
