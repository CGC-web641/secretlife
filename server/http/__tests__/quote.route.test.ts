import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { runAction, type ActionRuntime } from "@/server/http/action";
import { getQuoteAction, QUOTE_RATE_LIMIT } from "@/server/http/quote-action";
import { createCatalogHarness, type CatalogHarness } from "@/server/modules/catalog/__tests__/catalog-harness";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";

const ORIGIN = "http://localhost:3000"; // APP_URL of the test environment
let testDb: TestDb;
let h: CatalogHarness;

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  h = await createCatalogHarness(testDb.db);
});

const runtime = (origin = ORIGIN): ActionRuntime => ({
  headers: new Headers({ origin }),
  cookie: { get: () => undefined, set: () => undefined, clear: () => undefined },
  createContainer: () => h.c,
  resolveActor: async () => ({ type: "anonymous" }),
});

async function cart() {
  const sizeId = await h.size();
  const colourId = await h.colour();
  const { id: productId } = await h.product({ sizes: [{ sizeId, priceCents: 549_000 }], colourIds: [colourId] });
  return { items: [{ productId, sizeId, colourId, qty: 1 }], addOnCodes: [] };
}

describe("getQuote action", () => {
  it("returns the quote in the { ok, data } shape", async () => {
    const result = await runAction(runtime(), getQuoteAction, await cart());
    expect(result).toMatchObject({ ok: true, data: { subtotalCents: 549_000, shippingCents: 40_000, totalCents: 589_000 } });
  });

  it("rejects unknown keys", async () => {
    const input = await cart();
    const result = await runAction(runtime(), getQuoteAction, { ...input, totalCents: 1 });
    expect(result).toMatchObject({ ok: false, error: { code: "VALIDATION" } });
  });

  it("rejects a client-sent price on an item", async () => {
    const input = await cart();
    const result = await runAction(runtime(), getQuoteAction, { items: input.items.map((i) => ({ ...i, priceCents: 1 })) });
    expect(result).toMatchObject({ ok: false, error: { code: "VALIDATION" } });
  });

  it("refuses a cross-origin request", async () => {
    const result = await runAction(runtime("https://evil.example"), getQuoteAction, await cart());
    expect(result).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
  });

  it("refuses an oversized body", async () => {
    const result = await runAction(runtime(), getQuoteAction, { items: [], addOnCodes: ["x".repeat(20_000)] });
    expect(result).toMatchObject({ ok: false, error: { code: "VALIDATION", message: "The request is too large." } });
  });

  it("allows 60 quotes a minute per IP, then answers RATE_LIMITED", async () => {
    const input = await cart();
    for (let i = 0; i < QUOTE_RATE_LIMIT.limit; i++) {
      expect((await runAction(runtime(), getQuoteAction, input)).ok).toBe(true);
    }
    expect(await runAction(runtime(), getQuoteAction, input)).toMatchObject({ ok: false, error: { code: "RATE_LIMITED" } });
    h.c.ports.clock.advance(QUOTE_RATE_LIMIT.windowSeconds * 1000);
    expect((await runAction(runtime(), getQuoteAction, input)).ok).toBe(true);
  });
});
