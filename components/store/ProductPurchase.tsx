"use client";
import { useState } from "react";
import { Minus, Plus, Ruler, X, Check, Store } from "lucide-react";
import { ALL_SIZES, formatRs, type Product, type Size, type SizeGuide } from "@/lib/data";
import { useCart } from "./CartProvider";

export function ProductPurchase({ product, guide }: { product: Product; guide?: SizeGuide }) {
  const [size, setSize] = useState<Size | null>(null);
  const [qty, setQty] = useState(1);
  const [guideOpen, setGuideOpen] = useState(false);
  const { add } = useCart();
  const onSale = product.compareAtPrice && product.compareAtPrice > product.price;
  const stockOf = (s: Size) => product.stock[s] ?? 0;
  const low = size && stockOf(size) > 0 && stockOf(size) <= 2;

  return (
    <div>
      <p className="eyebrow">Secret Life</p>
      <h1 className="mt-3 h-display text-2xl md:text-[28px] leading-snug">{product.name}</h1>
      <p className="mt-4 text-lg tracking-[0.12em]">
        {onSale && <s className="mr-3 text-neutral-400">{formatRs(product.compareAtPrice!)}</s>}
        <span className={onSale ? "text-blush-deep" : "text-neutral-700"}>{formatRs(product.price).toUpperCase()}</span>
        {onSale && <span className="ml-3 align-middle bg-blush px-2 py-1 text-[10px] uppercase tracking-[0.15em] text-white">Sale</span>}
      </p>
      {/* Koko / Mintpay instalments intentionally hidden — not available yet */}

      <hr className="my-7" />
      <p className="text-[15px] leading-7 text-neutral-700">{product.description}</p>
      {product.modelNote && <p className="mt-5 text-sm font-medium">{product.modelNote}</p>}

      <button onClick={() => setGuideOpen(true)} className="mt-6 inline-flex items-center gap-2 bg-neutral-500 px-6 py-3.5 text-xs uppercase tracking-[0.2em] text-white hover:bg-ink transition">
        <Ruler size={15} /> Size guide
      </button>

      <fieldset className="mt-8">
        <legend className="mb-3 text-sm">Size: <span className="text-neutral-500">{size ?? "Select a size"}</span></legend>
        <div className="flex flex-wrap gap-3">
          {ALL_SIZES.map((s) => {
            const out = stockOf(s) === 0;
            return (
              <button key={s} disabled={out} onClick={() => setSize(s)} aria-pressed={size === s}
                className={`relative border px-4 py-3 text-sm transition ${size === s ? "border-ink text-ink" : "border-neutral-200 text-neutral-500 hover:border-neutral-400"} ${out ? "cursor-not-allowed text-neutral-300 line-through" : ""}`}>
                {s}
              </button>
            );
          })}
        </div>
        {low && <p className="mt-3 text-xs text-blush-deep">Only {stockOf(size!)} left in this size</p>}
      </fieldset>

      <div className="mt-6 inline-flex items-center border">
        <button className="px-5 py-4" onClick={() => setQty(Math.max(1, qty - 1))} aria-label="Decrease quantity"><Minus size={15} /></button>
        <span className="w-10 text-center">{qty}</span>
        <button className="px-5 py-4" onClick={() => setQty(qty + 1)} aria-label="Increase quantity"><Plus size={15} /></button>
      </div>

      <div className="mt-6 space-y-3">
        <button disabled={!size} className="btn-outline w-full disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-ink"
          onClick={() => size && add({ slug: product.slug, name: product.name, price: product.price, size, qty, image: product.images[0] })}>
          {size ? "Add to cart" : "Select a size"}
        </button>
        <button disabled={!size} className="btn-primary w-full">Buy it now</button>
      </div>

      <div className="mt-6 flex items-start gap-3 text-sm text-neutral-600">
        <Check size={16} className="mt-0.5 text-sage-deep" />
        <div><p>Island-wide delivery in 2–4 working days</p><p className="text-xs text-neutral-500 mt-1 flex items-center gap-1"><Store size={12} /> Cash on delivery available</p></div>
      </div>

      {guideOpen && guide && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" onClick={() => setGuideOpen(false)}>
          <div role="dialog" aria-label="Size guide" className="w-full max-w-2xl bg-white p-8" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between"><h2 className="h-display text-lg">Size guide · {guide.name}</h2><button onClick={() => setGuideOpen(false)} aria-label="Close"><X /></button></div>
            <div className="mt-6 overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="border-b text-left text-[11px] uppercase tracking-[0.15em] text-neutral-500"><th className="py-3 pr-4">Size</th>{guide.columns.map((c) => <th key={c} className="py-3 pr-4">{c} ({guide.unit})</th>)}</tr></thead>
                <tbody>{guide.rows.map((r) => <tr key={r.size} className="border-b last:border-0"><td className="py-3 pr-4 font-medium">{r.size}</td>{r.values.map((v, i) => <td key={i} className="py-3 pr-4">{v}</td>)}</tr>)}</tbody>
              </table>
            </div>
            {guide.note && <p className="mt-5 text-xs text-neutral-500">{guide.note}</p>}
          </div>
        </div>
      )}
    </div>
  );
}
