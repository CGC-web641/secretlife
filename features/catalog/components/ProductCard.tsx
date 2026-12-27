import Image from "next/image";
import Link from "next/link";
import { formatLkr } from "@/shared/format";
import type { ProductCardDto } from "@/shared/catalog";
import { cardPrice } from "../pricing";

/** Matches `.picture-grid`: two in a row on phones, four (or three, `.picture-grid-3`) from 768 px. */
const SIZES = { 4: "(min-width:1920px) 422px, (min-width:768px) 25vw, 50vw", 3: "(min-width:1920px) 576px, (min-width:768px) 33vw, 50vw" } as const;

/** `eager` = this card is above the fold. Cards use loading="eager" rather than `preload`: in a grid, which card is the LCP depends on the viewport, so preloading one triggers "preloaded but not used" warnings. */
export function ProductCard({ p, eager = false, className = "", columns = 4 }: { p: ProductCardDto; eager?: boolean; className?: string; columns?: 3 | 4 }) {
  const sizes = SIZES[columns];
  const { base, price } = cardPrice(p);
  const [first, second] = p.images;
  return (
    <Link href={`/products/${p.slug}`} className={`group block ${className}`}>
      <div className="relative aspect-[4/5] overflow-hidden border border-line bg-paper">
        {first && <Image src={first.url} alt={first.alt} fill loading={eager ? "eager" : undefined} sizes={sizes} className="object-cover transition duration-700 group-hover:opacity-0" />}
        {second && <Image src={second.url} alt="" fill sizes={sizes} className="object-cover opacity-0 transition duration-700 group-hover:opacity-100" />}
        <div className="absolute left-3 top-3 flex flex-col items-start gap-1">
          {p.discountPct !== null && <span className="bg-burgundy px-2 py-1 text-[10px] uppercase tracking-[0.15em] text-ivory">-{p.discountPct}%</span>}
          {p.soldOut && <span className="bg-ink px-2 py-1 text-[10px] uppercase tracking-[0.15em] text-ivory">Sold out</span>}
          {p.isNew && <span className="bg-paper px-2 py-1 text-[10px] uppercase tracking-[0.15em]">New</span>}
        </div>
        {p.kind === "personalised" && (
          <span className="absolute bottom-3 left-3 max-w-[calc(100%-1.5rem)] bg-ink/85 px-2 py-1 text-[10px] uppercase tracking-[0.15em] text-ivory">
            Add {p.photoSlots > 1 ? `${p.photoSlots} photos` : "your photo"}
          </span>
        )}
      </div>
      <div className="pt-3.5">
        <h3 className="font-serif text-xl leading-tight group-hover:text-burgundy md:text-[22px]">{p.name}</h3>
        <p className="mt-1.5 flex flex-wrap gap-x-2 text-[13px] tracking-[0.06em] text-stone">
          <span>From </span>
          {p.discountPct !== null && <s className="whitespace-nowrap">{formatLkr(base)}</s>}
          <span className={`whitespace-nowrap ${p.discountPct !== null ? "text-burgundy" : ""}`}>{formatLkr(price)}</span>
        </p>
      </div>
    </Link>
  );
}
