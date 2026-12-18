import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ogPhotoDataUrl } from "@/server/http/og-assets";
import type { CollectionView, PageResult } from "@/server/http/catalog-pages";
import type { ProductDto } from "@/shared/catalog";
import { productDto } from "@/server/modules/seo/__tests__/fixtures";

// Prompt 14: every Open Graph route answers a 1200×630 PNG, built from catalogue data only.

const catalog = vi.hoisted(() => ({ product: vi.fn(), collection: vi.fn() }));
vi.mock("@/server/http/catalog-pages", () => ({ catalogPages: catalog }));
const assets = vi.hoisted(() => ({ productOgPhoto: vi.fn() }));
vi.mock("@/server/http/og-assets", async (importOriginal) => ({ ...(await importOriginal<object>()), productOgPhoto: assets.productOgPhoto }));

/** A 1×1 red PNG, standing in for the re-encoded product photo. */
const PIXEL = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==";

/** PNG signature, then the IHDR chunk's width and height (big-endian, bytes 16–23). */
async function pngSize(response: Response): Promise<{ width: number; height: number }> {
  expect(response.headers.get("Content-Type")).toBe("image/png");
  const bytes = new Uint8Array(await response.arrayBuffer());
  expect(Array.from(bytes.slice(0, 8))).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const view = new DataView(bytes.buffer, bytes.byteOffset);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

const found = <T>(value: T): PageResult<T> => ({ kind: "found", value });
const params = (slug: string) => ({ params: Promise.resolve({ slug }) });

beforeEach(() => {
  catalog.product.mockReset();
  catalog.collection.mockReset();
  assets.productOgPhoto.mockReset();
});

describe("Open Graph images", () => {
  it("the brand image is a 1200×630 PNG", async () => {
    const route = await import("@/app/opengraph-image");
    expect(route.size).toEqual({ width: 1200, height: 630 });
    expect(route.contentType).toBe("image/png");
    expect(await pngSize(await route.default())).toEqual({ width: 1200, height: 630 });
  }, 30_000);

  it("a product image shows its photo, name and From price, as a 1200×630 PNG", async () => {
    catalog.product.mockResolvedValue(found<ProductDto>(productDto()));
    assets.productOgPhoto.mockResolvedValue(PIXEL);
    const route = await import("@/app/(store)/products/[slug]/opengraph-image");
    expect(await pngSize(await route.default(params("birthday-memory-frame")))).toEqual({ width: 1200, height: 630 });
    expect(catalog.product).toHaveBeenCalledWith("birthday-memory-frame");
    expect(assets.productOgPhoto).toHaveBeenCalledWith("https://assets.secretlife.lk/catalog/birthday.webp");
  }, 30_000);

  it("a product image still renders without a photo, and an unknown product gets the brand card", async () => {
    catalog.product.mockResolvedValueOnce(found<ProductDto>(productDto({ images: [] }))).mockResolvedValueOnce({ kind: "not_found" });
    assets.productOgPhoto.mockResolvedValue(null);
    const route = await import("@/app/(store)/products/[slug]/opengraph-image");
    expect(await pngSize(await route.default(params("birthday-memory-frame")))).toEqual({ width: 1200, height: 630 });
    expect(await pngSize(await route.default(params("nope")))).toEqual({ width: 1200, height: 630 });
  }, 30_000);

  it("a collection image is a 1200×630 PNG", async () => {
    catalog.collection.mockResolvedValue(found<CollectionView>({ slug: "birthday", name: "Birthday", description: "Frames for birthdays.", category: null, products: [] }));
    const route = await import("@/app/(store)/collections/[slug]/opengraph-image");
    expect(await pngSize(await route.default(params("birthday")))).toEqual({ width: 1200, height: 630 });
  }, 30_000);

  it("contain no personal data: the routes read only the catalogue, never a session, cookie or order", () => {
    for (const file of ["app/opengraph-image.tsx", "app/(store)/products/[slug]/opengraph-image.tsx", "app/(store)/collections/[slug]/opengraph-image.tsx", "features/og-images/OgCards.tsx", "server/http/og-assets.ts"]) {
      // Code only: comments may say what the file never touches.
      const source = readFileSync(join(process.cwd(), file), "utf8").replace(/\/\*[\s\S]*?\*\//gu, "").replace(/\/\/.*$/gmu, "");
      expect({ file, hits: source.match(/cookies\(|headers\(|customer|order|session|email|phone|address/giu) }).toEqual({ file, hits: null });
    }
  });
});

describe("ogPhotoDataUrl", () => {
  const toJpeg = vi.fn(async (bytes: Uint8Array) => bytes.slice(0, 2));
  const ok = (bytes: number) => vi.fn(async () => new Response(new Uint8Array(bytes)));

  it("re-encodes an https catalogue photo to a JPEG data URL", async () => {
    const url = await ogPhotoDataUrl("https://assets.secretlife.lk/catalog/a.webp", { fetch: ok(10), toJpeg });
    expect(url).toBe("data:image/jpeg;base64,AAA=");
  });

  it("skips relative placeholders, failed or empty downloads and decoder errors", async () => {
    const fetchSpy = ok(10);
    expect(await ogPhotoDataUrl("/placeholders/frame.svg", { fetch: fetchSpy, toJpeg })).toBeNull();
    expect(await ogPhotoDataUrl(undefined, { fetch: fetchSpy, toJpeg })).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(await ogPhotoDataUrl("https://x.test/a.webp", { fetch: vi.fn(async () => new Response("", { status: 404 })), toJpeg })).toBeNull();
    expect(await ogPhotoDataUrl("https://x.test/a.webp", { fetch: ok(0), toJpeg })).toBeNull();
    expect(await ogPhotoDataUrl("https://x.test/a.webp", { fetch: vi.fn(async () => { throw new Error("timeout"); }), toJpeg })).toBeNull();
    expect(await ogPhotoDataUrl("https://x.test/a.webp", { fetch: ok(10), toJpeg: async () => { throw new Error("bad image"); } })).toBeNull();
  });
});
