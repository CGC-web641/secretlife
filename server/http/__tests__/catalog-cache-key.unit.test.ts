import { beforeEach, describe, expect, it, vi } from "vitest";

// Boundary: record the key parts the storefront reads pass to Next's data cache.
const keys: string[][] = [];
vi.mock("next/cache", () => ({
  unstable_cache: (_read: unknown, keyParts: string[]) => {
    keys.push(keyParts);
    return async () => null;
  },
}));

const { CATALOG_CACHE_VERSION, catalogCacheKey, catalogPages } = await import("@/server/http/catalog-pages");

beforeEach(() => {
  keys.length = 0;
});

describe("catalogue data-cache keys", () => {
  it("start with the cache version, so a DTO shape change never reads entries from older code", () => {
    expect(catalogCacheKey(["catalog", "home"])).toEqual([`v${CATALOG_CACHE_VERSION}`, "catalog", "home"]);
  });

  it("are versioned for every storefront read", async () => {
    await catalogPages.storeOptions();
    await catalogPages.slugs();
    await catalogPages.home();
    expect(keys.length).toBeGreaterThan(0);
    for (const key of keys) expect(key[0]).toBe(`v${CATALOG_CACHE_VERSION}`);
  });
});
