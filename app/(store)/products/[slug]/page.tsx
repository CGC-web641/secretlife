import type { Metadata } from "next";
import Link from "next/link";
import { ProductCard, ProductGallery } from "@/features/catalog";
import { ProductConfigurator } from "@/features/configurator";
import { catalogPages, settle } from "@/server/http/catalog-pages";
import { formatLkr } from "@/shared/format";
import { SITE_URL } from "@/lib/site";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { JsonLd } from "@/components/ui/JsonLd";
import { breadcrumbJsonLd, productJsonLd, productMeta } from "@/server/modules/seo";
import { ProductReviews } from "@/features/reviews";
import { loadMyReviewAction, saveReviewAction } from "../reviews-actions";

const REVIEW_ACTIONS = { loadMine: loadMyReviewAction, save: saveReviewAction };

type Props = { params: Promise<{ slug: string }> };

/** Whole-rupee amounts read better in running text ("Rs 400"). */
const rupees = (cents: number) => formatLkr(cents).replace(/\.00$/, "");

/** Prerendered for every active product; renamed or archived slugs answer 308. */
export async function generateStaticParams(): Promise<{ slug: string }[]> {
  return (await catalogPages.slugs()).products.map((slug) => ({ slug }));
}
export const revalidate = 3600;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const result = await catalogPages.product((await params).slug);
  return result.kind === "found" ? productMeta(result.value) : {};
}

export default async function ProductPage({ params }: Props) {
  const p = settle(await catalogPages.product((await params).slug));
  const [related, { delivery }, reviews] = await Promise.all([catalogPages.related(p.id), catalogPages.storeOptions(), catalogPages.reviews(p.id)]);
  const cat = p.categories[0];
  const jsonLd = productJsonLd(p, { origin: SITE_URL, delivery, rating: reviews });
  const crumbs = breadcrumbJsonLd([{ name: "Home", path: "/" }, ...(cat ? [{ name: cat.name, path: `/collections/${cat.slug}` }] : []), { name: p.name }], SITE_URL);

  return (
    <>
      <nav aria-label="Breadcrumb" className="mx-auto max-w-7xl px-5 pt-3 text-[11px] uppercase tracking-[0.18em] text-stone md:px-10">
        <ol className="flex flex-wrap items-center">
          <li><Link href="/" className="inline-flex min-h-10 min-w-10 items-center hover:text-ink">Home</Link></li>
          {cat && <li className="flex items-center"><span className="mx-2" aria-hidden>/</span><Link href={`/collections/${cat.slug}`} className="inline-flex min-h-10 items-center hover:text-ink">{cat.name}</Link></li>}
          <li className="flex items-center"><span className="mx-2" aria-hidden>/</span><span className="text-ink" aria-current="page">{p.name}</span></li>
        </ol>
      </nav>

      <section className="mx-auto grid max-w-7xl gap-10 px-5 py-8 md:grid-cols-2 md:gap-16 md:px-10">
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

      <section className="wide pt-16 pb-4 md:pb-8" aria-label="Related products">
        <SectionHeading eyebrow="More to love" title="You may also like" />
        <div className="picture-grid">
          {related.map((r) => <ProductCard key={r.id} p={r} />)}
        </div>
      </section>

      {/* The owner wants reviews last, below "You may also like". */}
      <ProductReviews productId={p.id} slug={p.slug} data={reviews} actions={REVIEW_ACTIONS} />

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
      <div className="pb-4 pt-2 text-sm leading-relaxed text-stone">{children}</div>
    </details>
  );
}
