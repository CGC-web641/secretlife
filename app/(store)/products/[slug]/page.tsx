import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { activeProducts, categoryById, getProduct, relatedProducts, sizeGuides, SITE_URL, totalStock } from "@/lib/data";
import { ProductGallery } from "@/components/store/ProductGallery";
import { ProductPurchase } from "@/components/store/ProductPurchase";
import { ProductCard } from "@/components/store/ProductCard";
import { SectionHeading } from "@/components/store/SectionHeading";

type Props = { params: Promise<{ slug: string }> };

// Pre-render every product page at build time (fast + fully crawlable). Use `revalidate` for ISR once data is live.
export function generateStaticParams() {
  return activeProducts().map((p) => ({ slug: p.slug }));
}
export const revalidate = 300;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = getProduct((await params).slug);
  if (!p) return {};
  return {
    title: p.name,
    description: p.description.slice(0, 155),
    alternates: { canonical: `/products/${p.slug}` },
    openGraph: { title: p.name, description: p.description, images: p.images.map((url) => ({ url })) },
  };
}

export default async function ProductPage({ params }: Props) {
  const p = getProduct((await params).slug);
  if (!p) notFound();
  const cat = categoryById(p.categoryId);
  const guide = sizeGuides.find((g) => g.id === cat?.sizeGuideId);
  const related = relatedProducts(p);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: p.name,
    image: p.images.map((i) => `${SITE_URL}${i}`),
    description: p.description,
    sku: p.id,
    brand: { "@type": "Brand", name: "Secret Life" },
    category: cat?.name,
    offers: {
      "@type": "Offer",
      url: `${SITE_URL}/products/${p.slug}`,
      priceCurrency: "LKR",
      price: p.price,
      availability: totalStock(p) > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      itemCondition: "https://schema.org/NewCondition",
    },
  };
  const crumbs = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
      ...(cat ? [{ "@type": "ListItem", position: 2, name: cat.name, item: `${SITE_URL}/collections/${cat.slug}` }] : []),
      { "@type": "ListItem", position: cat ? 3 : 2, name: p.name },
    ],
  };

  return (
    <>
      <nav aria-label="Breadcrumb" className="mx-auto max-w-7xl px-4 pt-6 md:px-8 text-[11px] uppercase tracking-[0.18em] text-neutral-500">
        <Link href="/" className="hover:text-ink">Home</Link>
        {cat && <> <span className="mx-2">/</span><Link href={`/collections/${cat.slug}`} className="hover:text-ink">{cat.name}</Link></>}
        <span className="mx-2">/</span><span className="text-ink">{p.name}</span>
      </nav>

      <section className="mx-auto grid max-w-7xl gap-10 px-4 py-8 md:grid-cols-2 md:gap-16 md:px-8">
        <ProductGallery images={p.images} name={p.name} />
        <div className="md:sticky md:top-36 md:self-start">
          <ProductPurchase product={p} guide={guide} />
          <div className="mt-10 border-t">
            <Accordion title="Details & Care"><ul className="list-disc pl-5 space-y-1">{p.details.map((d) => <li key={d}>{d}</li>)}</ul></Accordion>
            <Accordion title="Delivery">Island-wide delivery within 2–4 working days. Rs 400 delivery fee; free on orders over Rs 12,000.</Accordion>
            <Accordion title="Exchanges">Exchanges accepted within 7 days of delivery for unworn items with tags attached.</Accordion>
          </div>
        </div>
      </section>

      {/* RELATED PRODUCTS */}
      <section className="mx-auto max-w-7xl px-4 pt-16 md:px-8" aria-label="Related products">
        <SectionHeading eyebrow="Complete the look" title="You may also like" />
        <div className="grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-4 md:gap-x-6">
          {related.map((r) => <ProductCard key={r.id} p={r} />)}
        </div>
      </section>

      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(crumbs) }} />
    </>
  );
}

function Accordion({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className="group border-b py-5">
      <summary className="flex cursor-pointer list-none items-center justify-between text-xs uppercase tracking-[0.2em]">
        {title}<span className="text-lg transition group-open:rotate-45">+</span>
      </summary>
      <div className="pt-4 text-sm leading-relaxed text-neutral-600">{children}</div>
    </details>
  );
}
