import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { newsletterSubscribers } from "@/server/db/schema";
import { createTestContainer, type TestContainer } from "@/tests/setup/test-container";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";

let testDb: TestDb;
let c: TestContainer;

// Boundary: swap the per-request container for one wired with fakes and PGlite.
vi.mock("@/server/container", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/container")>()),
  createRequestContainer: () => c,
}));

const { GET, POST } = await import("@/app/api/newsletter/unsubscribe/[token]/route");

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

const ID = "00000000-0000-4000-8000-000000000009";
const call = (handler: typeof POST, method: string, token: string) =>
  handler(new Request(`https://secretlife.test/api/newsletter/unsubscribe/${token}`, { method }), { params: Promise.resolve({ token }) });

async function subscribed(): Promise<string> {
  const now = c.ports.clock.now();
  await testDb.db.insert(newsletterSubscribers).values({ id: ID, email: "a@example.test", consentVersion: "v", consentWording: "w", requestedAt: now, confirmedAt: now, createdAt: now, updatedAt: now });
  return `s.${ID}.${await c.ports.hmac.hex(`newsletter:unsubscribe:subscriber:${ID}`)}`;
}
const unsubscribedAt = async () => (await testDb.db.select().from(newsletterSubscribers))[0]?.unsubscribedAt;

describe("/api/newsletter/unsubscribe/[token]", () => {
  it("POST unsubscribes at once, without an Origin (mail apps call it)", async () => {
    const response = await call(POST, "POST", await subscribed());
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await unsubscribedAt()).toEqual(c.ports.clock.now());
  });

  it("POST answers 404 for a token that isn't ours", async () => {
    const token = await subscribed();
    expect((await call(POST, "POST", token.replace("s.", "c."))).status).toBe(404);
    expect(await unsubscribedAt()).toBeNull();
  });

  it("GET changes nothing and shows the page with the button (link scanners open links)", async () => {
    const token = await subscribed();
    const response = await call(GET, "GET", token);
    expect([response.status, response.headers.get("Location")]).toEqual([303, `https://secretlife.test/newsletter/unsubscribe/${token}`]);
    expect(await unsubscribedAt()).toBeNull();
  });
});
