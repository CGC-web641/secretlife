"use client";
import { useState } from "react";
import { Check, Minus, Plus, ShieldCheck, Sparkles } from "lucide-react";
import { useCart } from "@/features/cart";
import { FrameSizeGuide } from "@/features/catalog";
import type { ProductDto, StockDto } from "@/shared/catalog";
import { MAX_QTY, previewLine, previewUnitPrice } from "@/shared/pricing-display";
import { formatLkr } from "@/shared/format";
import { cartLinesOf, newItem, resize, resolveItem, type ItemChoice, type ResolvedItem } from "../configurator-items";
import { ItemOptions } from "./ItemOptions";
import { ItemPersonalise } from "./ItemPersonalise";

const unitOf = (product: ProductDto, r: ResolvedItem) =>
  ({ sizePriceCents: r.size.priceCents, colourSurchargeCents: r.colour.surchargeCents, frameTypeCents: r.frameType?.priceCents ?? 0, discountPct: product.discountPct });

/**
 * Size, colour, frame type and personalisation picker. A quantity of N shows one panel per item,
 * each with its own choices and its own cart line (ADR 0034). Prices are integer cents from the
 * server; checkout re-prices everything.
 */
export function ProductConfigurator({ product }: { product: ProductDto }) {
  const [items, setItems] = useState<ItemChoice[]>(() => [newItem(product)]);
  const [guide, setGuide] = useState(false);
  const { add } = useCart();

  const qty = items.length;
  const resolved = items.map((item) => resolveItem(product, item));
  const first = resolved[0] ?? null;
  // Instant display price (the pricing engine's mirror); checkout re-prices everything on the server.
  const { base, price } = first ? previewUnitPrice(first.size.priceCents, first.colour.surchargeCents, first.frameType?.priceCents ?? 0, product.discountPct) : { base: 0, price: 0 };
  const total = resolved.reduce((sum, r) => sum + (r ? previewLine({ ...unitOf(product, r), qty: 1 }).lineTotalCents : 0), 0);
  const maxQty = Math.min(MAX_QTY, product.stock?.quantity ?? MAX_QTY);
  const purchasable = product.available && resolved.every((r) => r !== null);
  const personalised = product.kind === "personalised";

  const setQty = (n: number) => setItems((list) => resize(product, list, n));
  const change = (i: number) => (patch: Partial<ItemChoice>) => setItems((list) => list.map((item, j) => (j === i ? { ...item, ...patch } : item)));
  const addToCart = () => {
    if (!purchasable) return;
    for (const line of cartLinesOf(product, items)) add(line);
    setItems((list) => [newItem(product, list[0])]);
  };

  return (
    <div>
      <p className="eyebrow">{personalised ? "Personalised frame" : "Wall art"}</p>
      <h1 className="mt-3 h-display text-4xl md:text-[42px]">{product.name}</h1>
      <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-lg tracking-[0.08em]" aria-live="polite">
        {product.discountPct !== null && <s className="text-stone">{formatLkr(base)}</s>}
        <span className={product.discountPct !== null ? "text-burgundy" : "text-ink"}>{formatLkr(price)}</span>
        {product.discountPct !== null && <span className="bg-burgundy px-2 py-1 text-[10px] uppercase tracking-[0.15em] text-white">-{product.discountPct}%</span>}
      </p>

      {product.stock && <StockLabel stock={product.stock} />}

      <hr className="my-7" />
      <p className="text-[15px] leading-7 text-stone">{product.description}</p>

      {qty === 1 && items[0] && (
        <div className="mt-8">
          <ItemOptions product={product} choice={items[0]} resolved={first} onChange={change(0)} onGuide={() => setGuide(true)} />
          {personalised && <ItemPersonalise product={product} choice={items[0]} resolved={first} onChange={change(0)} />}
        </div>
      )}
      {qty > 1 && (
        <div className="mt-8 space-y-5">
          <p className="text-sm text-stone">Choose the options for each item. Each one is added to your cart separately.</p>
          {items.map((item, i) => {
            const r = resolved[i] ?? null;
            return (
              <section key={i} aria-labelledby={`item-${i}`} className="border border-line p-4 sm:p-5">
                <h2 id={`item-${i}`} className="mb-4 flex items-baseline justify-between gap-3 text-xs uppercase tracking-[0.2em]">
                  Item {i + 1}<span className="normal-case tracking-normal text-sm text-ink">{r ? formatLkr(previewLine({ ...unitOf(product, r), qty: 1 }).unitPriceCents) : "Unavailable"}</span>
                </h2>
                <ItemOptions product={product} choice={item} resolved={r} onChange={change(i)} onGuide={() => setGuide(true)} />
                {personalised && <ItemPersonalise product={product} choice={item} resolved={r} onChange={change(i)} />}
              </section>
            );
          })}
        </div>
      )}
      {personalised && <p className="mt-4 flex items-start gap-2 text-xs text-stone"><ShieldCheck size={15} className="mt-0.5 shrink-0 text-sage-deep" />We&apos;ll send you a digital proof on WhatsApp or email. Nothing is printed until you approve it.</p>}

      <div className="mt-7 flex gap-3">
        <div className="inline-flex items-center border">
          <button type="button" className="grid h-full w-11 place-items-center" onClick={() => setQty(Math.max(1, qty - 1))} aria-label="Decrease quantity"><Minus size={15} /></button>
          <span className="w-8 text-center" aria-live="polite" aria-label={`Quantity ${qty}`}>{qty}</span>
          <button type="button" className="grid h-full w-11 place-items-center" onClick={() => setQty(Math.min(maxQty, qty + 1))} disabled={qty >= maxQty} aria-label="Increase quantity"><Plus size={15} /></button>
        </div>
        {purchasable
          ? <button type="button" onClick={addToCart} className="btn-primary flex-1 px-2 text-[11px] tracking-[0.06em] sm:px-4 sm:text-xs sm:tracking-[0.22em]">Add to cart · <span className="ml-1.5 whitespace-nowrap normal-case">{formatLkr(total)}</span></button>
          : <p className="flex flex-1 items-center justify-center border border-stone/40 px-4 text-sm text-stone" role="status">Currently unavailable</p>}
      </div>

      {purchasable && product.stock?.soldOut && <p className="mt-3 text-sm text-stone">You can keep this in your cart, but you can&apos;t check out with it until it&apos;s back in stock.</p>}

      <ul className="mt-6 space-y-2 text-sm text-stone">
        {personalised && <li className="flex items-center gap-2"><Sparkles size={15} className="shrink-0 text-burgundy" />Proof within 24 hours · printed in 2–3 days after approval</li>}
        <li className="flex items-center gap-2"><Check size={15} className="shrink-0 text-sage-deep" />Island-wide delivery · card or bank transfer</li>
      </ul>

      <FrameSizeGuide open={guide} onClose={() => setGuide(false)} sizes={product.sizes} />
    </div>
  );
}

/** The owner's label, with the quantity while there is one to show. */
function StockLabel({ stock }: { stock: StockDto }) {
  if (stock.soldOut) return <p className="mt-3 text-xs font-medium uppercase tracking-[0.18em] text-burgundy">Sold out</p>;
  return (
    <p className="mt-3 text-xs uppercase tracking-[0.18em] text-sage-deep">
      <span className="font-medium">In stock</span>{stock.quantity ? ` · ${stock.quantity} available` : ""}
    </p>
  );
}
