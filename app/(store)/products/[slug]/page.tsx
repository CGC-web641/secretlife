import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { activeProducts, categories, getProduct, relatedProducts, salePrice, SITE_URL } from "@/lib/data";
import { ProductGallery } from "@/components/store/ProductGallery";
import { ProductConfigurator } from "@/components/store/ProductConfigurator";
import { ProductCard } from "@/components/store/ProductCard";
import { SectionHeading } from "@/components/store/SectionHeading";

type Props = { params: Promise<{ slug: string }> };

/** Shorten to a word boundary for meta descriptions. */
const clip = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, s.lastIndexOf(" ", n - 1))}…`);

export function generateStaticParams() {
  return activeProducts().map((p) => ({ slug: p.slug }));
}
export const revalidate = 300;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = getProduct((await params).slug);
  if (!p) return {};
  const title = p.kind === "personalised" ? `${p.name} — Custom Photo Frame Sri Lanka` : `${p.name} — Framed Print`;
  return {
    title,
    description: clip(p.description, 155),
    alternates: { canonical: `/products/${p.slug}` },
    openGraph: { title: p.name, description: p.description, images: p.images.map((url) => ({ url })) },
  };
}

export default async function ProductPage({ params }: Props) {
  const p = getProduct((await params).slug);
  if (!p) notFound();
  const cat = categories.find((c) => c.id === p.categoryIds[0]);
  const prices = p.sizePrices.map((s) => salePrice(s.price, p));

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: p.name,
    image: p.images.map((i) => `${SITE_URL}${i}`),
    description: p.description,
    sku: p.id,
    brand: { "@type": "Brand", name: "Secret Life" },
    category: p.kind === "personalised" ? "Personalised Photo Frames" : "Wall Art",
    offers: {
      "@type": "AggregateOffer",
      priceCurrency: "LKR",
      lowPrice: Math.min(...prices),
      highPrice: Math.max(...prices),
      offerCount: prices.length,
      availability: "https://schema.org/InStock",
      url: `${SITE_URL}/products/${p.slug}`,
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
      <nav aria-label="Breadcrumb" className="mx-auto max-w-7xl px-4 pt-3 text-[11px] uppercase tracking-[0.18em] text-neutral-600 md:px-8">
        <ol className="flex flex-wrap items-center">
          <li><Link href="/" className="inline-flex min-h-10 min-w-10 items-center hover:text-ink">Home</Link></li>
          {cat && <li className="flex items-center"><span className="mx-2" aria-hidden>/</span><Link href={`/collections/${cat.slug}`} className="inline-flex min-h-10 items-center hover:text-ink">{cat.name}</Link></li>}
          <li className="flex items-center"><span className="mx-2" aria-hidden>/</span><span className="text-ink" aria-current="page">{p.name}</span></li>
        </ol>
      </nav>

      <section className="mx-auto grid max-w-7xl gap-10 px-4 py-8 md:grid-cols-2 md:gap-16 md:px-8">
        <div className="md:sticky md:top-36 md:self-start"><ProductGallery images={p.images} name={p.name} /></div>
        <div>
          <ProductConfigurator product={p} />
          <div className="mt-10 border-t">
            <Accordion title="What's included"><ul className="list-disc space-y-1 pl-5">{p.included.map((d) => <li key={d}>{d}</li>)}</ul></Accordion>
            {p.kind === "personalised" && (
              <Accordion title="How it works">
                <ol className="list-decimal space-y-1 pl-5">
                  <li>Upload your photo(s) and add your text.</li>
                  <li>Our designer edits and sends a digital proof within 24 hours.</li>
                  <li>Approve it or ask for changes (2 free revisions).</li>
                  <li>We print, frame and deliver island-wide.</li>
                </ol>
              </Accordion>
            )}
            {p.kind === "personalised" && <Accordion title="Photo tips">Use the original photo from your phone or camera (not a screenshot or a WhatsApp-forwarded copy). Good, even lighting and faces in focus give the best results. We&apos;ll tell you if a photo is too low-resolution for the size you chose.</Accordion>}
            <Accordion title="Delivery">Island-wide delivery in 2–4 working days after printing. Rs 400 delivery fee, free on orders over Rs 12,000. Need it by a specific date? Tell us at checkout.</Accordion>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 pt-16 md:px-8" aria-label="Related products">
        <SectionHeading eyebrow="More to love" title="You may also like" />
        <div className="grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-4 md:gap-x-6">
          {relatedProducts(p).map((r) => <ProductCard key={r.id} p={r} />)}
        </div>
      </section>

      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(crumbs) }} />
    </>
  );
}

function Accordion({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className="group border-b py-2">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between text-xs uppercase tracking-[0.2em]">
        {title}<span className="text-lg transition group-open:rotate-45">+</span>
      </summary>
      <div className="pb-4 pt-2 text-sm leading-relaxed text-neutral-600">{children}</div>
    </details>
  );
}
