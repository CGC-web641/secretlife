import type { Metadata } from "next";
import { JsonLd } from "@/components/ui/JsonLd";
import { CollectionGrid } from "@/features/catalog";
import { SITE_URL } from "@/lib/site";
import { catalogPages, settle } from "@/server/http/catalog-pages";
import { breadcrumbJsonLd, collectionJsonLd, collectionMeta } from "@/server/modules/seo";
import { SPECIAL_COLLECTIONS } from "@/shared/catalog";

type Props = { params: Promise<{ slug: string }> };

/** Prerendered for the built-in collections and every visible category; renamed slugs answer 308. */
export async function generateStaticParams(): Promise<{ slug: string }[]> {
  const { categories } = await catalogPages.slugs();
  return [...new Set([...SPECIAL_COLLECTIONS, ...categories])].map((slug) => ({ slug }));
}
export const revalidate = 3600;

/** The canonical is always the bare collection URL: `?sort=` only reorders the same products. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const result = await catalogPages.collection((await params).slug);
  return result.kind === "found" ? collectionMeta(result.value) : {};
}

export default async function CollectionPage({ params }: Props) {
  const view = settle(await catalogPages.collection((await params).slug));
  const crumbs = breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: view.name }], SITE_URL);
  return (
    <section className="mx-auto max-w-7xl px-4 py-14 md:px-8">
      <header className="mb-12 text-center">
        <h1 className="h-display text-2xl md:text-3xl">{view.name}</h1>
        <p className="mt-3 text-sm text-neutral-700">{view.description}</p>
        {view.category?.intro && <p className="mx-auto mt-4 max-w-2xl text-sm leading-relaxed text-neutral-600">{view.category.intro}</p>}
      </header>
      <CollectionGrid products={view.products} />
      {view.category?.outro && <p className="mx-auto mt-14 max-w-2xl text-center text-sm leading-relaxed text-neutral-600">{view.category.outro}</p>}
      {/* The ItemList follows the server's (featured) order, which is what the page renders first. */}
      <JsonLd data={collectionJsonLd(view, view.products, SITE_URL)} />
      <JsonLd data={crumbs} />
    </section>
  );
}
