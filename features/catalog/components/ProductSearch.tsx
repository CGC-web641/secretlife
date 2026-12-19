"use client";
import Form from "next/form";
import { useSearchParams } from "next/navigation";
import { useDeferredValue, useState } from "react";
import { Search } from "lucide-react";
import type { ProductCardDto } from "@/shared/catalog";
import { searchByName } from "../search";
import { ProductCard } from "./ProductCard";

/** All products, narrowed by name as the visitor types. Enter puts the search in the URL, so it can be shared. */
export function ProductSearch({ products, initial = "" }: { products: readonly ProductCardDto[]; initial?: string }) {
  const [query, setQuery] = useState(initial);
  const term = useDeferredValue(query).trim();
  const found = searchByName(products, term);
  const count = `${found.length} product${found.length === 1 ? "" : "s"}`;

  return (
    <>
      <Form action="/search" role="search" aria-label="Product names" className="mx-auto mt-8 flex max-w-2xl items-center border-b border-ink">
        <label htmlFor="product-search" className="sr-only">Product name</label>
        <input id="product-search" name="q" type="search" maxLength={80} autoComplete="off" enterKeyHint="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Type a product name"
          className="min-w-0 flex-1 bg-transparent py-3 text-base outline-none placeholder:text-stone" />
        <button type="submit" aria-label="Search" className="grid h-11 w-11 shrink-0 place-items-center hover:text-burgundy"><Search size={20} strokeWidth={1.4} aria-hidden /></button>
      </Form>
      <p role="status" className="mb-10 mt-5 text-center text-sm text-stone">{term ? `${count} for “${term}”` : count}</p>
      <h2 className="sr-only">Products</h2>
      {found.length > 0 ? (
        <div className="grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-4 md:gap-x-6">
          {found.map((p, i) => <ProductCard key={p.id} p={p} eager={i < 2} />)}
        </div>
      ) : (
        <div className="py-10 text-center">
          <p className="text-sm text-stone">No product has that name. Try a shorter word, or see everything we make.</p>
          <button type="button" onClick={() => setQuery("")} className="btn-outline mt-6">Show all products</button>
        </div>
      )}
    </>
  );
}

/** The same search, starting from the URL's `?q=`. A new `q` (from the header) starts it again. */
export function ProductSearchFromUrl({ products }: { products: readonly ProductCardDto[] }) {
  const query = (useSearchParams().get("q") ?? "").slice(0, 80);
  return <ProductSearch key={query} products={products} initial={query} />;
}
