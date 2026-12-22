import Image from "next/image";
import Link from "next/link";
import { Wordmark } from "@/components/ui/Logo";

export interface PopupProduct {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly imageUrl: string | null;
  readonly discountPct: number | null;
}

/** Up to four in a row; more fill two rows, the longer one first. No row is left with a gap. */
function rowsOf(products: readonly PopupProduct[]): readonly (readonly PopupProduct[])[] {
  const split = products.length > 4 ? Math.ceil(products.length / 2) : products.length;
  return [products.slice(0, split), products.slice(split)].filter((row) => row.length > 0);
}

/** The pop-up's picture made from the products: the first beside the title, the others in rows under them. */
export function PopupProducts({ title, products, onOpen }: { title: string; products: readonly PopupProduct[]; onOpen: () => void }) {
  const [first, ...others] = products;
  if (!first) return null;
  return (
    <div className="grid gap-px bg-white">
      <div className={`grid grid-cols-2 gap-px ${others.length > 0 ? "h-[min(170px,28dvh)]" : "h-[min(300px,55dvh)]"}`}>
        <Tile product={first} onOpen={onOpen} />
        <div className="flex flex-col items-center justify-center gap-4 bg-ivory px-3 text-center">
          <p className="font-serif text-[32px] leading-none">{title}</p>
          <Wordmark className="text-[9px]" />
        </div>
      </div>
      {rowsOf(others).map((row) => (
        <div key={row[0]?.id} className="grid h-[min(132px,21dvh)] auto-cols-fr grid-flow-col gap-px">
          {row.map((product) => <Tile key={product.id} product={product} onOpen={onOpen} />)}
        </div>
      ))}
    </div>
  );
}

function Tile({ product: { slug, name, imageUrl, discountPct }, onOpen }: { product: PopupProduct; onOpen: () => void }) {
  return (
    <Link href={`/products/${slug}`} onClick={onOpen} aria-label={discountPct === null ? name : `${name}, ${discountPct}% off`} className="group relative overflow-hidden bg-sand focus-visible:z-10 focus-visible:outline-offset-[-3px]">
      {imageUrl && <Image src={imageUrl} alt="" fill sizes="(max-width: 400px) 50vw, 180px" className="object-cover transition duration-500 group-hover:scale-105" />}
      {discountPct !== null && <span className="absolute left-1.5 top-1.5 bg-burgundy px-1.5 py-0.5 text-[10px] text-ivory">-{discountPct}%</span>}
    </Link>
  );
}
