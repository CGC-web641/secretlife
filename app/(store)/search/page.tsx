import type { Metadata } from "next";
import { Suspense } from "react";
import { ProductSearch, ProductSearchFromUrl } from "@/features/catalog";
import { catalogPages } from "@/server/http/catalog-pages";
import { searchMeta } from "@/server/modules/seo";

export const metadata: Metadata = searchMeta();
/** Prerendered with every product; the browser filters by name, so a search never reaches the database. */
export const revalidate = 3600;

export default async function SearchPage() {
  const products = await catalogPages.all();
  return (
    <section className="mx-auto max-w-7xl px-5 py-14 md:px-10">
      <h1 className="h-display text-center text-4xl md:text-5xl">Search</h1>
      <Suspense fallback={<ProductSearch products={products} />}>
        <ProductSearchFromUrl products={products} />
      </Suspense>
    </section>
  );
}
