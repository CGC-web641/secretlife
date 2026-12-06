import Image from "next/image";
import Link from "next/link";
import { categories, newArrivals, specialOffers } from "@/lib/data";
import { ProductCard } from "@/components/store/ProductCard";
import { SectionHeading } from "@/components/store/SectionHeading";
import { Heart } from "@/components/store/Logo";

export default function HomePage() {
  const collections = categories.filter((c) => c.visible && c.featured);
  const arrivals = newArrivals().slice(0, 4);
  const offers = specialOffers().slice(0, 4);

  return (
    <>
      {/* HERO — full-bleed, header sits transparently on top (Yarn & Darn style) */}
      <section className="relative h-[92vh] min-h-[560px] w-full overflow-hidden bg-ink">
        <Image src="/placeholders/hero.svg" alt="Secret Life — new season collection" fill preload sizes="100vw" className="object-cover" />
        <div className="absolute inset-0 bg-gradient-to-b from-black/40 via-black/10 to-black/40" />
        <div className="absolute inset-x-0 bottom-20 px-6 text-center text-white">
          <p className="text-[11px] uppercase tracking-[0.4em] opacity-90">The Launch Collection</p>
          <h1 className="mt-4 font-serif text-5xl md:text-7xl italic font-normal">Every heart has a secret</h1>
          <p className="mx-auto mt-4 max-w-lg text-sm opacity-90">Romantic dresses, easy tops and coordinated sets — designed for the moments only you know about.</p>
          <div className="mt-8 flex justify-center gap-4">
            <Link href="/collections/new-arrivals" className="inline-flex bg-white px-8 py-4 text-xs uppercase tracking-[0.2em] text-ink hover:bg-blush hover:text-white transition">Shop New Arrivals</Link>
          </div>
        </div>
      </section>

      {/* SHOP THE COLLECTIONS */}
      <section className="mx-auto max-w-7xl px-4 py-20 md:px-8" aria-labelledby="collections">
        <SectionHeading eyebrow="Discover" title="Shop the Collections" />
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-5">
          {collections.map((c) => (
            <Link key={c.id} href={`/collections/${c.slug}`} className="group relative block aspect-[3/4] overflow-hidden bg-cream">
              <Image src={c.image} alt={`${c.name} collection`} fill sizes="(min-width:768px) 25vw, 50vw" className="object-cover transition duration-700 group-hover:scale-105" />
              <div className="absolute inset-0 bg-black/10 group-hover:bg-black/25 transition" />
              <div className="absolute inset-x-0 bottom-6 text-center text-white">
                <h3 className="h-display text-lg">{c.name}</h3>
                <span className="mt-2 inline-block text-[11px] uppercase tracking-[0.2em] border-b border-white/70 pb-0.5">Shop now</span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* NEW ARRIVALS */}
      <section className="mx-auto max-w-7xl px-4 pb-20 md:px-8">
        <SectionHeading eyebrow="Just landed" title="New Arrivals" href="/collections/new-arrivals" />
        <div className="grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-4 md:gap-x-6">
          {arrivals.map((p, i) => <ProductCard key={p.id} p={p} priority={i < 4} />)}
        </div>
      </section>

      {/* SPECIAL OFFERS — split banner + products */}
      <section className="bg-blush-soft py-20">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 md:grid-cols-5 md:px-8">
          <div className="relative md:col-span-2 min-h-[420px] overflow-hidden">
            <Image src="/placeholders/offer.svg" alt="Special offers" fill sizes="(min-width:768px) 40vw, 100vw" className="object-cover" />
            <div className="absolute inset-0 flex flex-col items-center justify-center p-8 text-center text-white">
              <Heart className="h-6 w-6" />
              <p className="mt-4 text-[11px] uppercase tracking-[0.4em]">Limited time</p>
              <h2 className="mt-3 font-serif text-5xl italic">Special Offers</h2>
              <p className="mt-3 text-sm opacity-90">Up to 25% off selected styles</p>
              <Link href="/collections/special-offers" className="mt-8 inline-flex border border-white px-8 py-3.5 text-xs uppercase tracking-[0.2em] hover:bg-white hover:text-ink transition">Shop the offers</Link>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-8 md:col-span-3">
            {offers.map((p) => <ProductCard key={p.id} p={p} />)}
          </div>
        </div>
      </section>

      {/* BRAND STORY */}
      <section className="mx-auto max-w-3xl px-6 py-24 text-center">
        <p className="eyebrow">Our story</p>
        <h2 className="mt-4 font-serif text-3xl md:text-4xl italic leading-snug">“The place of secret hearts” — clothing that feels like a little secret between you and your wardrobe.</h2>
        <p className="mt-6 text-sm leading-relaxed text-neutral-600">Secret Life is a Sri Lankan womenswear label creating feminine, wearable pieces in small batches. Island-wide delivery, cash on delivery and easy exchanges.</p>
      </section>

      {/* SERVICE STRIP */}
      <section className="border-y">
        <ul className="mx-auto grid max-w-7xl grid-cols-2 md:grid-cols-4 divide-x text-center">
          {["Island-wide delivery", "Cash on delivery", "Easy exchanges", "Secure checkout"].map((t) => (
            <li key={t} className="py-8 text-[11px] uppercase tracking-[0.25em]">{t}</li>
          ))}
        </ul>
      </section>
    </>
  );
}
