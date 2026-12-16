"use client";
import { useMemo, useSyncExternalStore } from "react";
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
const isSortKey = (value: string | null): value is SortKey => value !== null && Object.hasOwn(SORTS, value);

/** Fired after the sort changes the URL, so the store below re-reads it. */
const SORT_EVENT = "collection-sort";
const readSort = (): SortKey => {
  const fromUrl = new URLSearchParams(window.location.search).get("sort");
  return isSortKey(fromUrl) ? fromUrl : "featured";
};
const subscribe = (onChange: () => void): (() => void) => {
  window.addEventListener("popstate", onChange);
  window.addEventListener(SORT_EVENT, onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener(SORT_EVENT, onChange);
  };
};

/**
 * The sort lives in `?sort=` so a sorted view can be shared or bookmarked. The page is prerendered
 * in the featured order (server snapshot; the canonical never carries the parameter), and the
 * browser applies the URL's sort after hydration. Changing it updates the URL without navigating.
 */
function useSortParam(): [SortKey, (next: SortKey) => void] {
  const sort = useSyncExternalStore(subscribe, readSort, () => "featured" as const);
  const change = (next: SortKey) => {
    const url = new URL(window.location.href);
    if (next === "featured") url.searchParams.delete("sort");
    else url.searchParams.set("sort", next);
    window.history.replaceState(window.history.state, "", url);
    window.dispatchEvent(new Event(SORT_EVENT));
  };
  return [sort, change];
}

export function CollectionGrid({ products }: { products: readonly ProductCardDto[] }) {
  const [sort, setSort] = useSortParam();
  const list = useMemo(() => [...products].sort(SORTS[sort].fn), [products, sort]);

  return (
    <>
      <div className="mb-8 flex items-center justify-between border-y py-2 text-xs uppercase tracking-[0.18em] text-neutral-700">
        <span>{list.length} product{list.length === 1 ? "" : "s"}</span>
        <label className="flex items-center gap-2">Sort
          <select value={sort} onChange={(e) => { if (isSortKey(e.target.value)) setSort(e.target.value); }} className="min-h-10 bg-transparent uppercase outline-none focus-visible:ring-2 focus-visible:ring-ink">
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
