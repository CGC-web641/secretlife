import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { ProductCard } from "@/features/catalog";
import { BannerCarousel, BANNERS } from "@/features/home";
import { catalogPages, type HomeView } from "@/server/http/catalog-pages";
import { homeMeta } from "@/server/modules/seo";
import type { CategoryDto, ProductCardDto } from "@/shared/catalog";

export const metadata: Metadata = homeMeta();
/** Rebuilt in the background at most hourly; admin catalogue writes purge it at once (`catalog` tag). */
export const revalidate = 3600;

const PROMISES = ["Free digital proof before every print", "Two free revisions", "Hand-framed, delivered island-wide"];

const STEPS = [
  { title: "Upload your photos", text: "Choose a frame, pick the size and colour, and upload your favourite moments." },
  { title: "We design it", text: "Our designers retouch, colour-correct and lay out your photos with your names and dates." },
  { title: "Approve your proof", text: "Get a digital preview on WhatsApp or email within 24 hours. Two free revisions." },
  { title: "Framed & delivered", text: "Printed on premium paper, framed by hand and delivered island-wide." },
];

const container = "mx-auto max-w-7xl px-5 md:px-10";

export default async function HomePage() {
  const { categories, newArrivals, topOffer } = await catalogPages.home();
  // The owner's featured occasions, or every occasion when none is featured. Wall art has its own button above.
  const all = categories.filter((c) => c.type === "occasion");
  const featured = all.filter((c) => c.featured);
  const occasions = featured.length > 0 ? featured : all;
  return (
    <>
      <BannerCarousel banners={BANNERS} />
      <Intro />
      {occasions.length > 0 && <Occasions categories={occasions} />}
      {newArrivals.length > 0 && <NewArrivals products={newArrivals} />}
      <HowItWorks />
      {topOffer && <Offers offer={topOffer} />}
    </>
  );
}

function Intro() {
  return (
    <>
      <section className="px-5 pb-16 pt-14 text-center md:pb-[88px] md:pt-24">
        <p className="eyebrow"><span className="hidden sm:inline">Personalised </span>photo frames & wall art</p>
        <h1 className="mx-auto mt-5 max-w-[820px] font-serif text-[42px] font-normal italic leading-[1.08] tracking-[-0.01em] md:text-[64px]">Your moments, beautifully framed</h1>
        <p className="mx-auto mt-6 max-w-[560px] leading-[1.75] text-stone">Birthdays, anniversaries, graduations and weddings. Send us your photos and we&apos;ll edit, print and frame them into a gift they&apos;ll keep forever.</p>
        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row sm:gap-4 md:mt-10">
          <Link href="/collections/personalised" className="btn-primary md:px-10 md:tracking-[0.26em]">Create your frame</Link>
          <Link href="/collections/wall-art" className="btn-outline md:px-10 md:tracking-[0.26em]">Shop wall art</Link>
        </div>
      </section>
      <section aria-label="Our promise" className="border-y border-line bg-paper">
        <ul className="mx-auto grid max-w-7xl divide-y divide-line text-center md:grid-cols-3 md:divide-x md:divide-y-0">
          {PROMISES.map((text) => <li key={text} className="px-4 py-4 text-[11px] uppercase tracking-[0.18em] md:py-[26px] md:text-xs">{text}</li>)}
        </ul>
      </section>
    </>
  );
}

function Occasions({ categories }: { categories: readonly CategoryDto[] }) {
  return (
    <section className={`${container} pb-4 pt-16 md:pb-10 md:pt-28`} aria-labelledby="occasions">
      <SectionHeading id="occasions" eyebrow="Shop the collections" title="Shop by occasion" />
      <div className="grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-4 md:gap-x-6 md:gap-y-12">
        {categories.map((c) => (
          <Link key={c.id} href={`/collections/${c.slug}`} className="group block hover:text-burgundy">
            <div className="relative aspect-[3/4] overflow-hidden bg-sand">
              {c.imageUrl && <Image src={c.imageUrl} alt="" fill sizes="(min-width:1280px) 290px, (min-width:768px) 25vw, 50vw" className="object-cover transition duration-700 group-hover:scale-[1.03]" />}
            </div>
            <h3 className="mt-3.5 flex justify-between gap-2 text-[11px] font-medium uppercase tracking-[0.16em] md:mt-[18px] md:text-[13px] md:tracking-[0.22em]">{c.name}<span aria-hidden className="hidden md:inline">→</span></h3>
          </Link>
        ))}
      </div>
    </section>
  );
}

function NewArrivals({ products }: { products: readonly ProductCardDto[] }) {
  return (
    <section className={`${container} py-16 md:py-24`} aria-labelledby="arrivals">
      <SectionHeading id="arrivals" eyebrow="Just landed" title="New arrivals" href="/collections/new-arrivals" />
      <div className="grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-4 md:gap-x-6">
        {products.map((p) => <ProductCard key={p.id} p={p} />)}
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

/** Shown only while something is discounted: the biggest live percentage, and a photo of that product. */
function Offers({ offer }: { offer: NonNullable<HomeView["topOffer"]> }) {
  return (
    <section className={`${container} py-16 md:py-28`} aria-labelledby="offers">
      <div className="grid bg-ink text-ivory md:grid-cols-12">
        <div className="relative min-h-[300px] bg-sand md:col-span-7 md:min-h-[520px]">
          {offer.image && <Image src={offer.image.url} alt={offer.image.alt} fill sizes="(min-width:1280px) 700px, (min-width:768px) 58vw, 100vw" className="object-cover" />}
        </div>
        <div className="flex flex-col items-start justify-center gap-5 px-7 py-11 md:col-span-5 md:px-10 md:py-[72px] lg:px-14">
          <p className="text-[11px] font-medium uppercase tracking-[0.4em] text-[#D9B9BE]">Limited time</p>
          <h2 id="offers" className="h-display text-[44px] md:text-[52px]">Special offers</h2>
          <p className="leading-[1.7] text-line">Up to {offer.discountPct}% off selected frames and prints, while the season lasts.</p>
          <Link href="/collections/special-offers" className="mt-3 inline-flex border border-ivory px-9 py-4 text-xs font-medium uppercase tracking-[0.26em] transition hover:bg-ivory hover:text-ink">Shop the offers</Link>
        </div>
      </div>
    </section>
  );
}
