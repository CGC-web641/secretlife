import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { activeProducts, categories, getCategory, newArrivals, specialOffers, type Product } from "@/lib/data";
import { CollectionGrid } from "@/components/store/CollectionGrid";

type Props = { params: Promise<{ slug: string }> };

const special: Record<string, { name: string; description: string; list: () => Product[] }> = {
  "personalised": { name: "Personalised Photo Frames", description: "Upload your photos — we edit, print and frame them for you.", list: () => activeProducts().filter((p) => p.kind === "personalised") },
  "new-arrivals": { name: "New Arrivals", description: "The latest frames and prints from Secret Life.", list: newArrivals },
  "special-offers": { name: "Special Offers", description: "Limited-time prices on selected frames and wall art.", list: specialOffers },
};

function resolve(slug: string) {
  if (special[slug]) return special[slug];
  const c = getCategory(slug);
  if (!c) return null;
  return { name: c.name, description: c.description, list: () => activeProducts().filter((p) => p.categoryIds.includes(c.id)) };
}

export function generateStaticParams() {
  return [...Object.keys(special), ...categories.filter((c) => c.visible).map((c) => c.slug)].map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const r = resolve(slug);
  if (!r) return {};
  return { title: `${r.name} — Photo Frames & Gifts in Sri Lanka`, description: r.description, alternates: { canonical: `/collections/${slug}` } };
}

export default async function CollectionPage({ params }: Props) {
  const r = resolve((await params).slug);
  if (!r) notFound();
  const list = r.list();
  return (
    <section className="mx-auto max-w-7xl px-4 py-14 md:px-8">
      <header className="mb-12 text-center">
        <h1 className="h-display text-2xl md:text-3xl">{r.name}</h1>
        <p className="mt-3 text-sm text-neutral-700">{r.description}</p>
      </header>
      <CollectionGrid products={list} />
    </section>
  );
}
