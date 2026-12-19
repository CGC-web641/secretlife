import { describe, expect, it, vi } from "vitest";
import type { ProductCardDto } from "@/shared/catalog";
import { allProducts, biggestOffer } from "@/server/http/catalog-pages";

const card = (id: string): ProductCardDto => ({
  id, slug: id, name: id, kind: "wall_art", images: [], photoSlots: 0, isNew: false, discountPct: null, fromPriceCents: 1, fromSaleCents: 1, categoryIds: [], createdAt: "2026-12-01T00:00:00.000Z",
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
