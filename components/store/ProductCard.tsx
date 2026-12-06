import Image from "next/image";
import Link from "next/link";
import { formatRs, type Product } from "@/lib/data";

export function ProductCard({ p, priority = false }: { p: Product; priority?: boolean }) {
  const onSale = p.compareAtPrice && p.compareAtPrice > p.price;
  const pct = onSale ? Math.round((1 - p.price / p.compareAtPrice!) * 100) : 0;
  return (
    <Link href={`/products/${p.slug}`} className="group block">
      <div className="relative aspect-[3/4] overflow-hidden bg-cream">
        <Image src={p.images[0]} alt={p.name} fill preload={priority} sizes="(min-width:1024px) 25vw, 50vw" className="object-cover transition duration-700 group-hover:opacity-0" />
        {p.images[1] && <Image src={p.images[1]} alt="" fill sizes="(min-width:1024px) 25vw, 50vw" className="object-cover opacity-0 transition duration-700 group-hover:opacity-100" />}
        <div className="absolute left-3 top-3 flex flex-col gap-1">
          {onSale && <span className="bg-blush px-2 py-1 text-[10px] uppercase tracking-[0.15em] text-white">-{pct}%</span>}
          {p.isNew && !onSale && <span className="bg-white px-2 py-1 text-[10px] uppercase tracking-[0.15em]">New</span>}
        </div>
      </div>
      <div className="pt-4 text-center">
        <h3 className="text-[12px] uppercase tracking-[0.18em]">{p.name}</h3>
        <p className="mt-1.5 text-sm text-neutral-600">
          {onSale && <s className="mr-2 text-neutral-400">{formatRs(p.compareAtPrice!)}</s>}
          <span className={onSale ? "text-blush-deep" : ""}>{formatRs(p.price)}</span>
        </p>
      </div>
    </Link>
  );
}
