import { describe, expect, it, vi } from "vitest";
import type { ProductCardDto } from "@/shared/catalog";
import { allProducts, biggestOffer, highlights } from "@/server/http/catalog-pages";

const card = (id: string): ProductCardDto => ({
  id, slug: id, name: id, kind: "wall_art", images: [], photoSlots: 0, isNew: false, discountPct: null, fromPriceCents: 1, fromSaleCents: 1, soldOut: false, categoryIds: [], createdAt: "2026-12-01T00:00:00.000Z",
});

describe("allProducts", () => {
  it("follows the cursor, so a catalogue longer than one page is searched in full", async () => {
    const listProducts = vi.fn()
      .mockResolvedValueOnce({ items: [card("a"), card("b")], nextCursor: "next" })
      .mockResolvedValueOnce({ items: [card("c")], nextCursor: null });
    expect((await allProducts({ listProducts })).map((p) => p.id)).toEqual(["a", "b", "c"]);
    expect(listProducts.mock.calls.map(([query]) => (query as { cursor?: string }).cursor)).toEqual([undefined, "next"]);
  });
});

describe("biggestOffer", () => {
  it("picks the highest live discount, or nothing when no product is discounted", () => {
    const image = { url: "/b.svg", alt: "B" };
    expect(biggestOffer([card("a"), { ...card("b"), discountPct: 25, images: [image] }, { ...card("c"), discountPct: 10 }])).toEqual({ discountPct: 25, image });
    expect(biggestOffer([card("a")])).toBeNull();
  });
});

describe("highlights (the home page's pop-up)", () => {
  it("are the newest products, or the biggest discounts first, at most nine", async () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ ...card(`p${i}`), discountPct: i + 1 }));
    const listProducts = vi.fn(async ({ limit }: { limit?: number | undefined }) => ({ items: many.slice(0, limit), nextCursor: null }));
    expect((await highlights({ listProducts }, "new_arrivals")).map((p) => p.id)).toEqual(many.slice(0, 9).map((p) => p.id));
    expect(listProducts).toHaveBeenCalledWith(expect.objectContaining({ special: "new-arrivals" }));
    expect((await highlights({ listProducts }, "special_offers")).map((p) => p.discountPct)).toEqual([12, 11, 10, 9, 8, 7, 6, 5, 4]);
  });
});
