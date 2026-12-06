import Image from "next/image";
import Link from "next/link";
import { formatRs, fromPrice, salePrice, type Product } from "@/lib/data";

export function ProductCard({ p, priority = false }: { p: Product; priority?: boolean }) {
  const base = fromPrice(p);
  const price = salePrice(base, p);
  return (
    <Link href={`/products/${p.slug}`} className="group block">
      <div className="relative aspect-[4/5] overflow-hidden bg-cream">
        <Image src={p.images[0]} alt={p.name} fill priority={priority} sizes="(min-width:1024px) 25vw, 50vw" className="object-cover transition duration-700 group-hover:opacity-0" />
        {p.images[1] && <Image src={p.images[1]} alt="" fill sizes="(min-width:1024px) 25vw, 50vw" className="object-cover opacity-0 transition duration-700 group-hover:opacity-100" />}
        <div className="absolute left-3 top-3 flex flex-col items-start gap-1">
          {p.discountPct && <span className="bg-blush px-2 py-1 text-[10px] uppercase tracking-[0.15em] text-white">-{p.discountPct}%</span>}
          {p.isNew && !p.discountPct && <span className="bg-white px-2 py-1 text-[10px] uppercase tracking-[0.15em]">New</span>}
        </div>
        {p.kind === "personalised" && (
          <span className="absolute bottom-3 left-3 bg-ink/85 px-2 py-1 text-[10px] uppercase tracking-[0.15em] text-white">
            Add {p.photoSlots > 1 ? `${p.photoSlots} photos` : "your photo"}
          </span>
        )}
      </div>
      <div className="pt-4 text-center">
        <h3 className="text-[12px] uppercase tracking-[0.18em]">{p.name}</h3>
        <p className="mt-1.5 text-sm text-neutral-600">
          <span className="text-neutral-400">From </span>
          {p.discountPct && <s className="mr-2 text-neutral-400">{formatRs(base)}</s>}
          <span className={p.discountPct ? "text-blush-deep" : ""}>{formatRs(price)}</span>
        </p>
      </div>
    </Link>
  );
}
