import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { settings } from "@/server/db/schema";
import { ADMIN_SESSION_COOKIE } from "@/server/http/admin-cookie";
import { CART_COOKIE } from "@/server/http/cart-cookie";
import { CUSTOMER_SESSION_COOKIE } from "@/server/http/customer-cookie";
import { UPLOAD_BODY_LIMIT } from "@/server/http/upload-routes";
import { createAuthHarness, type AuthHarness } from "@/server/modules/auth/__tests__/auth-harness";
import { createCustomerHarness, type CustomerHarness } from "@/server/modules/customers/__tests__/customer-harness";
import { fileStart } from "@/tests/fixtures/images";
import type { TestContainer } from "@/tests/setup/test-container";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";

const ORIGIN = "http://localhost:3000"; // APP_URL of the test environment
let testDb: TestDb;
let store: CustomerHarness;
let staff: AuthHarness;
let current: TestContainer;

// Boundary: swap the per-request container for one wired with fakes and PGlite.
vi.mock("@/server/container", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/container")>()),
  createRequestContainer: () => current,
}));

const { POST: storeSign } = await import("@/app/api/uploads/sign/route");
const { POST: storeComplete } = await import("@/app/api/uploads/complete/route");
const { POST: cartPhotos } = await import("@/app/api/uploads/cart/route");
const { POST: staffSign } = await import("@/app/api/admin/uploads/sign/route");
const { POST: staffComplete } = await import("@/app/api/admin/uploads/complete/route");

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  store = createCustomerHarness(testDb.db);
  staff = createAuthHarness(testDb.db);
  current = store.c;
});

const PHOTO = { purpose: "photo", contentType: "image/jpeg", contentLength: 4096, originalName: "IMG_0001.jpg", owner: { type: "cart" } };
const IMAGE = { purpose: "product_image", contentType: "image/jpeg", contentLength: 4096, originalName: "frame.jpg", owner: { type: "catalog" } };

function post(path: string, body: unknown, options: { cookie?: string; origin?: string } = {}): Request {
  const headers: Record<string, string> = { "content-type": "application/json", origin: options.origin ?? ORIGIN };
  if (options.cookie) headers.cookie = options.cookie;
  return new Request(`${ORIGIN}${path}`, { method: "POST", headers, body: typeof body === "string" ? body : JSON.stringify(body) });
}

/** The cart cookie's `name=value` pair from a response. */
function cartCookie(response: Response): string {
  const header = response.headers.get("set-cookie") ?? "";
  const pair = header.split(";")[0] ?? "";
  if (!pair.startsWith(`${CART_COOKIE}=`)) throw new Error("no cart cookie");
  return pair;
}

/** What the browser's PUT does with the signed URL. */
async function putBytes(c: TestContainer, url: string, bytes: Uint8Array): Promise<void> {
  const key = new URL(url).pathname.replace(/^\/+/, "");
  await c.ports.storage.put({ bucket: "private", key }, bytes, { contentType: "image/jpeg" });
}

describe("POST /api/uploads/sign", () => {
  it("signs a photo for a new visitor and sets an HttpOnly cart cookie, uncached", async () => {
    const response = await storeSign(post("/api/uploads/sign", PHOTO), {});
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    await expect(response.json()).resolves.toEqual({ data: { uploadId: expect.any(String), url: expect.stringMatching(/^memory:\/\/private\//), method: "PUT", headers: { "content-type": "image/jpeg" }, expiresAt: expect.any(String) } });
    const setCookie = response.headers.get("set-cookie") ?? "";
    expect(setCookie).toMatch(new RegExp(`^${CART_COOKIE}=[A-Za-z0-9_-]+\\.[0-9a-f]+; Path=/; Max-Age=\\d+; HttpOnly; Secure; SameSite=Lax$`));
  });

  it("keeps the same cart (and sets no new cookie) when the visitor already has one", async () => {
    const cookie = cartCookie(await storeSign(post("/api/uploads/sign", PHOTO), {}));
    const again = await storeSign(post("/api/uploads/sign", PHOTO, { cookie }), {});
    expect(again.status).toBe(200);
    expect(again.headers.get("set-cookie")).toBeNull();
  });

  it("treats a forged cart cookie as no cart", async () => {
    const forged = `${CART_COOKIE}=AAAAAAAAAAAAAAAAAAAAAA.${"0".repeat(64)}`;
    const response = await storeSign(post("/api/uploads/sign", PHOTO, { cookie: forged }), {});
    expect(response.status).toBe(200);
    expect(cartCookie(response)).not.toBe(forged);
  });

  it("refuses a cross-site request", async () => {
    const response = await storeSign(post("/api/uploads/sign", PHOTO, { origin: "https://evil.example" }), {});
    expect(response.status).toBe(403);
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("refuses a body over 4 KiB, invalid JSON and unknown fields", async () => {
    const big = await storeSign(post("/api/uploads/sign", { ...PHOTO, originalName: "x".repeat(UPLOAD_BODY_LIMIT) }), {});
    // The shared body reader (API-4) answers 400 "too large", before any work.
    expect(big.status).toBe(400);
    await expect(big.json()).resolves.toMatchObject({ error: { message: "The request is too large." } });
    expect((await storeSign(post("/api/uploads/sign", "{not json"), {})).status).toBe(400);
    expect((await storeSign(post("/api/uploads/sign", { ...PHOTO, key: "chosen/by/client" }), {})).status).toBe(400);
  });

  it("answers 409 when the quota is used up and 429 past the rate limit", async () => {
    await testDb.db.insert(settings).values({ key: "upload_limits", value: { photo: { perOwner: 1 } }, updatedAt: store.c.ports.clock.now() });
    const cookie = cartCookie(await storeSign(post("/api/uploads/sign", PHOTO), {}));
    expect((await storeSign(post("/api/uploads/sign", PHOTO, { cookie }), {})).status).toBe(409);
    let last = 0;
    for (let i = 0; i < 60; i++) last = (await storeSign(post("/api/uploads/sign", PHOTO), {})).status;
    expect(last).toBe(429);
  });

  it("ignores the staff cookie: a catalogue image needs the admin route", async () => {
    const owner = await staff.staff({ role: "owner" });
    const session = await staff.signIn(owner);
    const response = await storeSign(post("/api/uploads/sign", IMAGE, { cookie: `${ADMIN_SESSION_COOKIE}=${session}` }), {});
    expect(response.status).toBe(401);
  });
});

describe("POST /api/uploads/complete", () => {
  it("verifies the visitor's photo and reports quality for the print size", async () => {
    const signed = await storeSign(post("/api/uploads/sign", PHOTO), {});
    const cookie = cartCookie(signed);
    const { data } = (await signed.json()) as { data: { uploadId: string; url: string } };
    await putBytes(store.c, data.url, fileStart("jpeg"));
    const response = await storeComplete(post("/api/uploads/complete", { uploadId: data.uploadId, printSize: { widthIn: 12, heightIn: 16 } }, { cookie }), {});
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    await expect(response.json()).resolves.toEqual({ data: { uploadId: data.uploadId, mime: "image/jpeg", width: 2400, height: 3000, quality: { lowResolution: false } } });
  });

  it("answers 403 without the cart that started the upload, and 400 for a rejected file", async () => {
    const signed = await storeSign(post("/api/uploads/sign", PHOTO), {});
    const cookie = cartCookie(signed);
    const { data } = (await signed.json()) as { data: { uploadId: string; url: string } };
    await putBytes(store.c, data.url, fileStart("text"));
    expect((await storeComplete(post("/api/uploads/complete", { uploadId: data.uploadId }), {})).status).toBe(403);
    const rejected = await storeComplete(post("/api/uploads/complete", { uploadId: data.uploadId }, { cookie }), {});
    expect(rejected.status).toBe(400);
    await expect(rejected.json()).resolves.toMatchObject({ error: { message: expect.stringContaining("isn't an image") } });
  });

  it("lets a signed-in customer upload a slip to their own order", async () => {
    const customer = await store.customer();
    const session = await store.signIn(customer);
    const order = await store.f.makeOrder({ customer: await store.row(customer) });
    const body = { purpose: "slip", contentType: "application/pdf", contentLength: 4096, originalName: "slip.pdf", owner: { type: "order", orderId: order.id } };
    const cookie = `${CUSTOMER_SESSION_COOKIE}=${session}`;
    const signed = await storeSign(post("/api/uploads/sign", body, { cookie }), {});
    expect(signed.status).toBe(200);
    expect(signed.headers.get("set-cookie")).toBeNull();
    const { data } = (await signed.json()) as { data: { uploadId: string; url: string } };
    await putBytes(store.c, data.url, fileStart("pdf"));
    expect((await storeComplete(post("/api/uploads/complete", { uploadId: data.uploadId }, { cookie }), {})).status).toBe(200);
  });
});

describe("POST /api/admin/uploads/{sign,complete}", () => {
  it("lets an owner upload a catalogue image, with no cart cookie", async () => {
    current = staff.c;
    const owner = await staff.staff({ role: "owner" });
    const cookie = `${ADMIN_SESSION_COOKIE}=${await staff.signIn(owner)}`;
    const signed = await staffSign(post("/api/admin/uploads/sign", IMAGE, { cookie }), {});
    expect(signed.status).toBe(200);
    expect(signed.headers.get("set-cookie")).toBeNull();
    const { data } = (await signed.json()) as { data: { uploadId: string; url: string } };
    await putBytes(staff.c, data.url, fileStart("jpeg"));
    const done = await staffComplete(post("/api/admin/uploads/complete", { uploadId: data.uploadId }, { cookie }), {});
    expect(done.status).toBe(200);
    await expect(done.json()).resolves.toMatchObject({ data: { mime: "image/webp" } });
  });

  it("refuses designers (403), customers and visitors (401)", async () => {
    current = staff.c;
    const designer = await staff.staff({ role: "designer" });
    const designerCookie = `${ADMIN_SESSION_COOKIE}=${await staff.signIn(designer)}`;
    expect((await staffSign(post("/api/admin/uploads/sign", IMAGE, { cookie: designerCookie }), {})).status).toBe(403);
    expect((await staffSign(post("/api/admin/uploads/sign", IMAGE), {})).status).toBe(401);

    current = store.c;
    const customer = await store.customer();
    const cookie = `${CUSTOMER_SESSION_COOKIE}=${await store.signIn(customer)}`;
    expect((await staffSign(post("/api/admin/uploads/sign", IMAGE, { cookie }), {})).status).toBe(401);
  });

  it("never accepts a photo for a visitor cart on the staff route", async () => {
    current = staff.c;
    expect((await staffSign(post("/api/admin/uploads/sign", PHOTO), {})).status).not.toBe(200);
  });
});

describe("POST /api/uploads/cart", () => {
  const PATH = "/api/uploads/cart";

  it("discards a photo of the cart in the cookie, and nobody else's", async () => {
    const signed = await storeSign(post("/api/uploads/sign", PHOTO), {});
    const cookie = cartCookie(signed);
    const { data } = (await signed.json()) as { data: { uploadId: string; url: string } };
    const bytes = fileStart("jpeg");
    await putBytes(current, data.url, bytes);
    expect((await storeComplete(post("/api/uploads/complete", { uploadId: data.uploadId }, { cookie }), {})).status).toBe(200);

    const body = { keep: [], discard: [data.uploadId] };
    for (const other of [{}, { cookie: `${CART_COOKIE}=${"x".repeat(22)}.forged` }]) {
      const ignored = await cartPhotos(post(PATH, body, other), {});
      expect(ignored.headers.get("set-cookie")).toBeNull();
      expect(await ignored.json()).toEqual({ data: { kept: 0, discarded: 0 } });
    }
    const response = await cartPhotos(post(PATH, body, { cookie }), {});
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ data: { kept: 0, discarded: 1 } });
  });

  it("refuses other sites and unknown fields", async () => {
    expect((await cartPhotos(post(PATH, { keep: [], discard: [] }, { origin: "https://evil.test" }), {})).status).toBe(403);
    expect((await cartPhotos(post(PATH, { keep: [], discard: [], cartId: "x" }), {})).status).toBe(400);
  });
});
