import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Upload, Wand2, MessageCircleHeart, Truck } from "lucide-react";
import { ProductCard } from "@/features/catalog";
import { catalogPages } from "@/server/http/catalog-pages";
import { homeMeta } from "@/server/modules/seo";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { Heart } from "@/components/ui/Logo";

export const metadata: Metadata = homeMeta();
/** Rebuilt in the background at most hourly; admin catalogue writes purge it at once (`catalog` tag). */
export const revalidate = 3600;

const STEPS = [
  { icon: Upload, title: "Upload your photos", text: "Choose a frame, pick the size and colour, and upload your favourite moments." },
  { icon: Wand2, title: "We design it", text: "Our designers retouch, colour-correct and lay out your photos with your names and dates." },
  { icon: MessageCircleHeart, title: "Approve your proof", text: "Get a digital preview on WhatsApp or email within 24 hours. Two free revisions." },
  { icon: Truck, title: "Framed & delivered", text: "Printed on premium paper, framed by hand and delivered island-wide." },
];

export default async function HomePage() {
  const { categories, newArrivals: arrivals, specialOffers: offers, wallArt } = await catalogPages.home();
  const occasions = categories.filter((c) => c.featured);
  const giftOccasions = categories.filter((c) => c.type === "occasion");

  return (
    <>
      {/* HERO: promotional banner (shown uncropped, its text is part of the image), then the page heading */}
      {/* Desk-calendar 10% offer: live campaign confirmed by the owner (Dec 2026). Remove the banner when it ends. */}
      <section className="w-full bg-ink">
        <div className="relative mx-auto aspect-[1200/630] w-full max-w-[1600px]">
          <Image
            src="/banners/desk-calendars-2027.png"
            alt="Customised 2027 desk calendars, 10% off. Add your favourite photos. www.secretlife.lk"
            fill
            preload
            sizes="(min-width:1600px) 1600px, 100vw"
            className="object-contain"
          />
        </div>
        <div className="px-6 pb-16 pt-10 text-center text-white">
          <p className="text-[11px] uppercase tracking-[0.4em] opacity-90">Personalised photo frames & wall art</p>
          <h1 className="mt-4 font-serif text-5xl font-normal italic md:text-7xl">Your moments, beautifully framed</h1>
          <p className="mx-auto mt-4 max-w-xl text-sm opacity-90">Birthdays, anniversaries, graduations and weddings — send us your photos and we&apos;ll edit, print and frame them into a gift they&apos;ll keep forever.</p>
          <div className="mt-8 flex flex-wrap justify-center gap-4">
            <Link href="/collections/personalised" className="inline-flex bg-white px-8 py-4 text-xs uppercase tracking-[0.2em] text-ink transition hover:bg-blush hover:text-white">Create your frame</Link>
            <Link href="/collections/wall-art" className="inline-flex border border-white px-8 py-4 text-xs uppercase tracking-[0.2em] text-white transition hover:bg-white hover:text-ink">Shop wall art</Link>
          </div>
        </div>
      </section>

      {/* OCCASION STRIP (suwada.lk style quick links) */}
      <nav aria-label="Shop by occasion" className="border-b">
        <ul className="mx-auto flex max-w-7xl gap-3 overflow-x-auto px-4 py-5 md:justify-center md:px-8">
          {categories.map((c) => (
            <li key={c.id}><Link href={`/collections/${c.slug}`} className="block whitespace-nowrap rounded-full border px-5 py-3 text-[11px] uppercase tracking-[0.2em] transition hover:border-ink hover:bg-ink hover:text-white">{c.name}</Link></li>
          ))}
        </ul>
      </nav>

      {/* SHOP BY OCCASION */}
      <section className="mx-auto max-w-7xl px-4 py-20 md:px-8" aria-labelledby="occasions">
        <SectionHeading id="occasions" eyebrow="Shop the collections" title="Shop by Occasion" />
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-5">
          {occasions.map((c) => (
            <Link key={c.id} href={`/collections/${c.slug}`} className="group relative block aspect-[4/5] overflow-hidden bg-cream md:aspect-[5/4]">
              {c.imageUrl && <Image src={c.imageUrl} alt={`${c.name} photo frames`} fill sizes="(min-width:768px) 33vw, 50vw" className="object-cover transition duration-700 group-hover:scale-105" />}
              <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent" />
              <div className="absolute inset-x-0 bottom-6 text-center text-white">
                <h3 className="h-display text-lg">{c.name}</h3>
                <span className="mt-2 inline-block border-b border-white/70 pb-0.5 text-[11px] uppercase tracking-[0.2em]">Shop now</span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section className="bg-cream py-20" aria-labelledby="how">
        <div className="mx-auto max-w-7xl px-4 md:px-8">
          <SectionHeading id="how" eyebrow="Simple & personal" title="How it works" />
          <ol className="grid gap-10 md:grid-cols-4">
            {STEPS.map(({ icon: Icon, title, text }, i) => (
              <li key={title} className="text-center">
                <div className="relative mx-auto grid h-16 w-16 place-items-center rounded-full border border-ink/20 bg-white">
                  <Icon size={24} strokeWidth={1.4} />
                  <span className="absolute -right-1 -top-1 grid h-6 w-6 place-items-center rounded-full bg-blush-deep text-[11px] text-white" aria-hidden>{i + 1}</span>
                </div>
                <h3 className="mt-5 text-xs uppercase tracking-[0.2em]">{title}</h3>
                <p className="mx-auto mt-3 max-w-[240px] text-sm leading-relaxed text-neutral-600">{text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* NEW ARRIVALS */}
      <section className="mx-auto max-w-7xl px-4 py-20 md:px-8">
        <SectionHeading eyebrow="Just landed" title="New Arrivals" href="/collections/new-arrivals" />
        <div className="grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-4 md:gap-x-6">
          {arrivals.map((p) => <ProductCard key={p.id} p={p} />)}
        </div>
      </section>

      {/* SPECIAL OFFERS */}
      <section className="bg-blush-soft py-20">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 md:grid-cols-5 md:px-8">
          <div className="relative min-h-[420px] overflow-hidden md:col-span-2">
            <Image src="/placeholders/offer.svg" alt="Special offers on photo frames" fill sizes="(min-width:768px) 40vw, 100vw" className="object-cover" />
            <div className="absolute inset-0 flex flex-col items-center justify-center p-8 text-center text-white">
              <Heart className="h-6 w-6" />
              <p className="mt-4 text-[11px] uppercase tracking-[0.4em]">Limited time</p>
              <h2 className="mt-3 text-5xl font-semibold">Special Offers</h2>
              <p className="mt-3 text-sm opacity-90">Up to 25% off selected frames & prints</p>
              <Link href="/collections/special-offers" className="mt-8 inline-flex border border-white px-8 py-3.5 text-xs uppercase tracking-[0.2em] transition hover:bg-white hover:text-ink">Shop the offers</Link>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-8 md:col-span-3">
            {offers.map((p) => <ProductCard key={p.id} p={p} />)}
          </div>
        </div>
      </section>

      {/* WALL ART */}
      <section className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-20 md:grid-cols-4 md:px-8">
        <div className="md:pr-6">
          <p className="eyebrow">Ready to hang</p>
          <h2 className="mt-3 h-display text-2xl">Wall Art</h2>
          <p className="mt-4 text-sm leading-relaxed text-neutral-600">Calm botanicals, warm abstracts and Sri Lankan landscapes — framed and ready for your walls. No photos needed.</p>
          <Link href="/collections/wall-art" className="btn-outline mt-6">Explore wall art</Link>
        </div>
        <div className="grid grid-cols-2 gap-4 md:col-span-3 md:grid-cols-3">
          {wallArt.map((p, i) => <ProductCard key={p.id} p={p} className={i === 2 ? "hidden md:block" : ""} />)}
        </div>
      </section>

      {/* GIFT FINDER: the owner's visible occasions, so a link can't outlive a renamed or hidden one */}
      {giftOccasions.length > 0 && <section className="border-y bg-white py-16 text-center">
        <p className="eyebrow">Not sure what to pick?</p>
        <h2 className="mt-3 text-3xl font-semibold md:text-4xl">What are you celebrating?</h2>
        <div className="mx-auto mt-8 flex max-w-3xl flex-wrap justify-center gap-3 px-4">
          {giftOccasions.map((c) => (
            <Link key={c.id} href={`/collections/${c.slug}`} className="border border-neutral-400 px-6 py-3 text-sm transition hover:border-ink hover:bg-ink hover:text-white">{c.name}</Link>
          ))}
        </div>
        <p className="mt-6 text-xs text-neutral-500">Gift wrapping and a handwritten card available at checkout.</p>
      </section>}

      {/* BRAND STORY */}
      <section className="mx-auto max-w-3xl px-6 py-24 text-center">
        <p className="eyebrow">Our story</p>
        <h2 className="mt-4 text-3xl font-semibold leading-snug md:text-4xl">“The place of secret hearts” — where the photos on your phone become the memories on your wall.</h2>
        <p className="mt-6 text-sm leading-relaxed text-neutral-600">Secret Life is a Sri Lankan studio that edits, prints and hand-frames your most precious moments. Every frame is checked by a real designer and approved by you before it&apos;s printed.</p>
      </section>

      {/* PROMISE STRIP */}
      <section className="border-y" aria-label="Our promise">
        <ul className="mx-auto grid max-w-7xl grid-cols-2 gap-px bg-neutral-200 text-center md:grid-cols-4">
          {["Free digital proof", "Premium archival prints", "Island-wide delivery", "Secure card payments"].map((t) => (
            <li key={t} className="bg-white px-2 py-8 text-[11px] uppercase tracking-[0.25em]">{t}</li>
          ))}
        </ul>
      </section>
    </>
  );
}
