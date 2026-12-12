"use client";
import { useMemo, useState } from "react";
import type { ProductCardDto } from "@/shared/catalog";
import { cardPrice } from "../pricing";
import { ProductCard } from "./ProductCard";

const price = (p: ProductCardDto) => cardPrice(p).price;

/** "Featured" keeps the server's order (the owner's order; newest first on New Arrivals). */
const SORTS = {
  featured: { label: "Featured", fn: () => 0 },
  "price-asc": { label: "Price, low to high", fn: (a: ProductCardDto, b: ProductCardDto) => price(a) - price(b) },
  "price-desc": { label: "Price, high to low", fn: (a: ProductCardDto, b: ProductCardDto) => price(b) - price(a) },
  newest: { label: "Newest", fn: (a: ProductCardDto, b: ProductCardDto) => b.createdAt.localeCompare(a.createdAt) },
} as const;
type SortKey = keyof typeof SORTS;

export function CollectionGrid({ products }: { products: readonly ProductCardDto[] }) {
  const [sort, setSort] = useState<SortKey>("featured");
  const list = useMemo(() => [...products].sort(SORTS[sort].fn), [products, sort]);

  return (
    <>
      <div className="mb-8 flex items-center justify-between border-y py-2 text-xs uppercase tracking-[0.18em] text-neutral-700">
        <span>{list.length} product{list.length === 1 ? "" : "s"}</span>
        <label className="flex items-center gap-2">Sort
          <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className="min-h-10 bg-transparent uppercase outline-none focus-visible:ring-2 focus-visible:ring-ink">
            {Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
        </label>
      </div>
      <h2 className="sr-only">Products</h2>
      {list.length ? (
        <div className="grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-4 md:gap-x-6">
          {list.map((p, i) => <ProductCard key={p.id} p={p} eager={i < 2} />)}
        </div>
      ) : (
        <p className="py-16 text-center text-sm text-neutral-600">New pieces are on the way. Check back soon.</p>
      )}
    </>
  );
}
