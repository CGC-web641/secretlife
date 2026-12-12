import type { Metadata } from "next";
import Link from "next/link";
import { ProductCard, ProductGallery } from "@/features/catalog";
import { ProductConfigurator } from "@/features/configurator";
import { catalogPages, settle } from "@/server/http/catalog-pages";
import { salePriceCents, type ProductDto } from "@/shared/catalog";
import { formatLkr } from "@/shared/format";
import { SITE_URL } from "@/lib/site";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { JsonLd } from "@/components/ui/JsonLd";

type Props = { params: Promise<{ slug: string }> };

/** Shorten to a word boundary for meta descriptions. */
const clip = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, s.lastIndexOf(" ", n - 1))}…`);
/** Image URLs are relative for the bundled placeholders and absolute for R2; JSON-LD needs absolute ones. */
const absolute = (url: string) => (url.startsWith("/") ? `${SITE_URL}${url}` : url);
/** Whole-rupee amounts read better in running text ("Rs 400"). */
const rupees = (cents: number) => formatLkr(cents).replace(/\.00$/, "");

/** Prerendered for every active product; renamed or archived slugs answer 308. */
export async function generateStaticParams(): Promise<{ slug: string }[]> {
  return (await catalogPages.slugs()).products.map((slug) => ({ slug }));
}
export const revalidate = 3600;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const result = await catalogPages.product((await params).slug);
  if (result.kind !== "found") return {};
  const p = result.value;
  const title = p.seoTitle ?? (p.kind === "personalised" ? `${p.name} — Custom Photo Frame Sri Lanka` : `${p.name} — Framed Print`);
  return {
    title,
    description: p.seoDescription ?? clip(p.description, 155),
    alternates: { canonical: `/products/${p.slug}` },
    openGraph: { title: p.name, description: p.description, images: p.images.map((i) => ({ url: i.url, alt: i.alt })) },
  };
}

function productJsonLd(p: ProductDto): Record<string, unknown> {
  // Schema.org prices are decimal rupees; ours are integer cents.
  const prices = p.sizes.map((s) => salePriceCents(s.priceCents, p.discountPct) / 100);
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: p.name,
    image: p.images.map((i) => absolute(i.url)),
    description: p.description,
    sku: p.id,
    brand: { "@type": "Brand", name: "Secret Life" },
    category: p.kind === "personalised" ? "Personalised Photo Frames" : "Wall Art",
    ...(prices.length > 0 && {
      offers: {
        "@type": "AggregateOffer",
        priceCurrency: "LKR",
        lowPrice: Math.min(...prices),
        highPrice: Math.max(...prices),
        offerCount: prices.length,
        availability: p.available ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
        url: `${SITE_URL}/products/${p.slug}`,
      },
    }),
  };
}

export default async function ProductPage({ params }: Props) {
  const p = settle(await catalogPages.product((await params).slug));
  const [related, { delivery }] = await Promise.all([catalogPages.related(p.id), catalogPages.storeOptions()]);
  const cat = p.categories[0];
  const jsonLd = productJsonLd(p);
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
            <Accordion title="Delivery">Island-wide delivery in 2–4 working days after printing. {rupees(delivery.feeCents)} delivery fee, free on orders over {rupees(delivery.freeThresholdCents)}. Need it by a specific date? Tell us at checkout.</Accordion>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 pt-16 md:px-8" aria-label="Related products">
        <SectionHeading eyebrow="More to love" title="You may also like" />
        <div className="grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-4 md:gap-x-6">
          {related.map((r) => <ProductCard key={r.id} p={r} />)}
        </div>
      </section>

      <JsonLd data={jsonLd} />
      <JsonLd data={crumbs} />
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
