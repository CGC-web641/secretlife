import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { ProductCard } from "@/features/catalog";
import { BannerCarousel, BANNERS, CustomerReviews, PromoPopup } from "@/features/home";
import { HOME_SECTIONS } from "@/components/layout/store-nav";
import { catalogPages, type HomeView } from "@/server/http/catalog-pages";
import { homeContent } from "@/server/http/home-content";
import { homeMeta } from "@/server/modules/seo";
import { balancedColumns, type CategoryDto, type CategoryType, type ProductCardDto } from "@/shared/catalog";
import type { HomeContentDto } from "@/shared/schemas/settings";

export const metadata: Metadata = homeMeta();
/** Rebuilt in the background at most hourly; admin catalogue writes purge it at once (`catalog` tag). */
export const revalidate = 3600;

const PROMISES = ["Premium archival prints", "Island-wide delivery", "Personalised experience"];

const STEPS = [
  { title: "Upload your photos", text: "Choose a frame, pick the size and colour, and upload your favourite moments." },
  { title: "We design it", text: "Our designers retouch, colour-correct and lay out your photos with your names and dates." },
  { title: "Approve your proof", text: "Get a digital preview on WhatsApp or email within 24 hours. Two free revisions." },
  { title: "Framed & delivered", text: "Printed on premium paper, framed by hand and delivered island-wide." },
];

const container = "mx-auto max-w-7xl px-5 md:px-10";
/** The header menu links to these sections; the margin keeps their titles clear of the sticky header. */
const anchor = "scroll-mt-16 md:scroll-mt-32";

export default async function HomePage() {
  const [{ categories, newArrivals, topOffer }, { banners, popup, offer, reviews }] = await Promise.all([catalogPages.home(), homeContent()]);
  const occasions = homeTiles(categories, "occasion");
  const wallArt = homeTiles(categories, "collection");
  const promoted = popup ? await catalogPages.highlights(popup.kind) : [];
  return (
    <>
      {/* It never leads to an empty page: it waits for a new product or a live discount. */}
      {popup && promoted.length > 0 && <PromoPopup popup={popup} products={promoted.map(({ id, slug, name, images, discountPct }) => ({ id, slug, name, discountPct, imageUrl: images[0]?.url ?? null }))} />}
      <BannerCarousel banners={banners.length > 0 ? banners : BANNERS} />
      <Intro />
      {occasions.length > 0 && <CategoryTiles id={HOME_SECTIONS.occasions} eyebrow="Shop the collections" title="Shop by occasion" categories={occasions} className="pb-4 pt-4 md:pb-10 md:pt-8" />}
      {newArrivals.length > 0 && <NewArrivals products={newArrivals} />}
      <HowItWorks />
      {wallArt.length > 0 && <CategoryTiles id={HOME_SECTIONS.wallArt} eyebrow="Ready to hang" title="Shop wall art" categories={wallArt} className={`pt-16 md:pt-28 ${topOffer ? "" : "pb-16 md:pb-28"}`} />}
      {topOffer && <Offers offer={topOffer} content={offer} />}
      <CustomerReviews reviews={reviews} />
      <OurStory />
      <Promises />
    </>
  );
}

function Intro() {
  return (
    <section className="px-5 pb-10 pt-14 text-center md:pb-12 md:pt-24">
      <p className="eyebrow"><span className="hidden sm:inline">Personalised </span>photo frames & wall art</p>
      <h1 className="mx-auto mt-5 max-w-[820px] font-serif text-[42px] font-normal italic leading-[1.08] tracking-[-0.01em] md:text-[64px]">Your moments, beautifully framed</h1>
      <p className="mx-auto mt-6 max-w-[560px] leading-[1.75] text-stone">Birthdays, anniversaries, graduations and weddings. Send us your photos and we&apos;ll edit, print and frame them into a gift they&apos;ll keep forever.</p>
      <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row sm:gap-4 md:mt-10">
        <Link href="/collections/personalised" className="btn-primary md:px-10 md:tracking-[0.26em]">Create your frame</Link>
        <Link href="/collections/wall-art" className="btn-outline md:px-10 md:tracking-[0.26em]">Shop wall art</Link>
      </div>
    </section>
  );
}

function OurStory() {
  return (
    <section aria-labelledby="story" className="px-5 py-16 text-center md:py-28">
      <p className="eyebrow">Our story</p>
      <h2 id="story" className="h-display mx-auto mt-5 max-w-[900px] text-[34px] md:text-[52px]">“The place of secret hearts” — where the photos on your phone become the memories on your wall.</h2>
      <p className="mx-auto mt-6 max-w-[680px] leading-[1.75] text-stone">Secret Life is a Sri Lankan studio that edits, prints and hand-frames your most precious moments. Every frame is checked by a real designer and approved by you before it&apos;s printed.</p>
    </section>
  );
}

function Promises() {
  return (
    <section aria-label="Our promise" className="border-y border-line bg-paper">
      <ul className="mx-auto grid max-w-7xl divide-y divide-line text-center md:grid-cols-3 md:divide-x md:divide-y-0">
        {PROMISES.map((text) => <li key={text} className="px-4 py-5 text-[11px] uppercase tracking-[0.18em] md:py-10 md:text-xs">{text}</li>)}
      </ul>
    </section>
  );
}

/**
 * One main category's subcategories for the home page: the featured ones, or all when none is
 * featured. A category at /collections/wall-art stands for all wall art, so it isn't a tile beside its own parts.
 */
function homeTiles(categories: readonly CategoryDto[], type: CategoryType): readonly CategoryDto[] {
  const all = categories.filter((c) => c.type === type);
  const parts = all.filter((c) => c.slug !== "wall-art");
  const tiles = parts.length > 0 ? parts : all;
  const featured = tiles.filter((c) => c.featured);
  return featured.length > 0 ? featured : tiles;
}

function CategoryTiles({ id, eyebrow, title, categories, className }: { id: string; eyebrow: string; title: string; categories: readonly CategoryDto[]; className: string }) {
  return (
    <section id={id} className={`wide ${anchor} ${className}`} aria-labelledby={`${id}-title`}>
      <SectionHeading id={`${id}-title`} eyebrow={eyebrow} title={title} />
      <div className="picture-grid gap-y-3 md:gap-y-6 xl:gap-y-[38px]">
        {categories.map((c) => (
          <Link key={c.id} href={`/collections/${c.slug}`} className="group relative grid aspect-[4/5] place-items-center overflow-hidden bg-sand text-ivory">
            {c.imageUrl && <Image src={c.imageUrl} alt="" fill sizes="(min-width:1920px) 422px, (min-width:768px) 25vw, 50vw" className="object-cover transition duration-700 group-hover:scale-[1.03]" />}
            {/* An even tint, and a shadow around the name, keep it readable on a pale picture. */}
            <span aria-hidden className="absolute inset-0 bg-ink/35" />
            <h3 className="relative px-2 text-center text-sm font-semibold uppercase tracking-[0.1em] [text-shadow:0_0_3px_rgb(30_27_25/0.7),0_0_16px_rgb(30_27_25/0.9)] md:text-lg lg:text-[22px] 2xl:text-[28px]">{c.name}</h3>
          </Link>
        ))}
      </div>
    </section>
  );
}

function NewArrivals({ products }: { products: readonly ProductCardDto[] }) {
  const columns = balancedColumns(products.length);
  return (
    <section id={HOME_SECTIONS.newArrivals} className={`wide ${anchor} pb-16 pt-10 md:pb-24`} aria-labelledby="new-arrivals-title">
      <SectionHeading id="new-arrivals-title" eyebrow="Just landed" title="New arrivals" href="/collections/new-arrivals" />
      {/* Up to 8 cards; 5 and 6 go three across so the second row isn't a lone card. */}
      <div className={`picture-grid ${columns === 3 ? "picture-grid-3" : ""}`}>
        {products.map((p) => <ProductCard key={p.id} p={p} columns={columns} />)}
      </div>
    </section>
  );
}

function HowItWorks() {
  return (
    <section className="mt-12 border-y border-line bg-paper md:mt-0" aria-labelledby="how">
      <div className={`${container} py-16 md:py-[104px]`}>
        <SectionHeading id="how" eyebrow="Simple & personal" title="How it works" />
        <ol className="grid md:grid-cols-4 md:gap-10">
          {STEPS.map(({ title, text }, i) => (
            <li key={title} className="grid grid-cols-[56px_1fr] border-t border-brass py-5 md:block md:pb-0 md:pt-7">
              <span aria-hidden className="font-serif text-[32px] leading-none text-burgundy md:text-[44px]">0{i + 1}</span>
              <div className="md:mt-3.5">
                <h3 className="text-xs font-medium uppercase tracking-[0.2em] md:text-[13px] md:tracking-[0.22em]">{title}</h3>
                <p className="mt-2 text-sm leading-[1.7] text-stone md:mt-3.5 md:text-[15px]">{text}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/** Shown only while something is discounted. The owner's words and image; without them, the biggest live percentage and that product's photo. */
function Offers({ offer, content }: { offer: NonNullable<HomeView["topOffer"]>; content: HomeContentDto["offer"] }) {
  const image = content.imageUrl ? { url: content.imageUrl, alt: "" } : offer.image;
  return (
    <section id={HOME_SECTIONS.offers} className={`${container} ${anchor} py-16 md:py-28`} aria-labelledby="special-offers-title">
      <div className="grid bg-ink text-ivory md:grid-cols-12">
        <div className="relative min-h-[300px] bg-sand md:col-span-7 md:min-h-[520px]">
          {image && <Image src={image.url} alt={image.alt} fill sizes="(min-width:1280px) 700px, (min-width:768px) 58vw, 100vw" className="object-cover" />}
        </div>
        <div className="flex flex-col items-start justify-center gap-5 px-7 py-11 md:col-span-5 md:px-10 md:py-[72px] lg:px-14">
          {content.eyebrow && <p className="text-[11px] font-medium uppercase tracking-[0.4em] text-[#D9B9BE]">{content.eyebrow}</p>}
          <h2 id="special-offers-title" className="h-display text-[44px] md:text-[52px]">{content.title}</h2>
          <p className="leading-[1.7] text-line">{content.text || `Up to ${offer.discountPct}% off selected frames and prints, while the season lasts.`}</p>
          <Link href="/collections/special-offers" className="mt-3 inline-flex border border-ivory px-9 py-4 text-xs font-medium uppercase tracking-[0.26em] transition hover:bg-ivory hover:text-ink">Shop the offers</Link>
        </div>
      </div>
    </section>
  );
}
