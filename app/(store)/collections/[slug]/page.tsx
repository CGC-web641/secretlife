import type { Metadata } from "next";
import { CollectionGrid } from "@/features/catalog";
import { catalogPages, settle } from "@/server/http/catalog-pages";
import { SPECIAL_COLLECTIONS } from "@/shared/catalog";

type Props = { params: Promise<{ slug: string }> };

/** Prerendered for the built-in collections and every visible category; renamed slugs answer 308. */
export async function generateStaticParams(): Promise<{ slug: string }[]> {
  const { categories } = await catalogPages.slugs();
  return [...new Set([...SPECIAL_COLLECTIONS, ...categories])].map((slug) => ({ slug }));
}
export const revalidate = 3600;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const result = await catalogPages.collection(slug);
  if (result.kind !== "found") return {};
  const { name, description, category } = result.value;
  return {
    title: category?.seoTitle ?? `${name} — Photo Frames & Gifts in Sri Lanka`,
    description: category?.seoDescription ?? description,
    alternates: { canonical: `/collections/${slug}` },
  };
}

export default async function CollectionPage({ params }: Props) {
  const view = settle(await catalogPages.collection((await params).slug));
  return (
    <section className="mx-auto max-w-7xl px-4 py-14 md:px-8">
      <header className="mb-12 text-center">
        <h1 className="h-display text-2xl md:text-3xl">{view.name}</h1>
        <p className="mt-3 text-sm text-neutral-700">{view.description}</p>
        {view.category?.intro && <p className="mx-auto mt-4 max-w-2xl text-sm leading-relaxed text-neutral-600">{view.category.intro}</p>}
      </header>
      <CollectionGrid products={view.products} />
      {view.category?.outro && <p className="mx-auto mt-14 max-w-2xl text-center text-sm leading-relaxed text-neutral-600">{view.category.outro}</p>}
    </section>
  );
}
