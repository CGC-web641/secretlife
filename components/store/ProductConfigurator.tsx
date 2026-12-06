"use client";
import { useMemo, useState } from "react";
import { Check, Minus, Plus, Ruler, ShieldCheck, Sparkles } from "lucide-react";
import { formatRs, frameColours, frameSizes, TEXT_FIELD_LABELS, type Product, type TextField } from "@/lib/data";
import { useCart, type UploadedPhoto } from "./CartProvider";
import { PhotoDropzone } from "./PhotoDropzone";
import { FrameSizeGuide } from "./FrameSizeGuide";

const PLACEHOLDERS: Record<TextField, string> = {
  names: "e.g. Nethmi & Kasun", date: "e.g. 12 June 2021", message: "e.g. Five years, a lifetime to go", title: "e.g. Happy 25th Birthday",
};

export function ProductConfigurator({ product }: { product: Product }) {
  const sizes = product.sizePrices.map((sp) => ({ ...frameSizes.find((s) => s.id === sp.sizeId)!, price: sp.price }));
  const colours = frameColours.filter((c) => product.colourIds.includes(c.id) && c.active);
  const [sizeId, setSizeId] = useState(sizes[0].id);
  const [colourId, setColourId] = useState(colours[0].id);
  const [qty, setQty] = useState(1);
  const [photos, setPhotos] = useState<(UploadedPhoto | null)[]>(Array(product.photoSlots).fill(null));
  const [text, setText] = useState<Partial<Record<TextField, string>>>({});
  const [instructions, setInstructions] = useState("");
  const [guide, setGuide] = useState(false);
  const { add } = useCart();

  const size = sizes.find((s) => s.id === sizeId)!;
  const colour = colours.find((c) => c.id === colourId)!;
  const base = size.price + colour.surcharge;
  const price = useMemo(() => (product.discountPct ? Math.round(base * (1 - product.discountPct / 100)) : base), [base, product.discountPct]);
  const personalised = product.kind === "personalised";
  const uploaded = photos.filter(Boolean).length;

  const addToCart = () => {
    add({
      slug: product.slug, name: product.name, image: product.images[0], kind: product.kind,
      sizeLabel: `${size.label} · ${size.dims}`, colourName: colour.name, colourHex: colour.hex,
      unitPrice: price, qty, photoSlots: product.photoSlots, textFields: product.textFields, photos, personalisation: text, instructions,
    });
    setPhotos(Array(product.photoSlots).fill(null)); setText({}); setInstructions(""); setQty(1);
  };

  return (
    <div>
      <p className="eyebrow">{personalised ? "Personalised frame" : "Wall art"}</p>
      <h1 className="mt-3 h-display text-2xl leading-snug md:text-[28px]">{product.name}</h1>
      <p className="mt-4 text-lg tracking-[0.12em]">
        {product.discountPct && <s className="mr-3 text-neutral-400">{formatRs(base)}</s>}
        <span className={product.discountPct ? "text-blush-deep" : "text-neutral-700"}>{formatRs(price).toUpperCase()}</span>
        {product.discountPct && <span className="ml-3 bg-blush px-2 py-1 align-middle text-[10px] uppercase tracking-[0.15em] text-white">-{product.discountPct}%</span>}
      </p>

      <hr className="my-7" />
      <p className="text-[15px] leading-7 text-neutral-700">{product.description}</p>

      {/* Size */}
      <fieldset className="mt-8">
        <div className="mb-3 flex items-center justify-between">
          <legend className="text-sm">Frame size: <span className="text-neutral-500">{size.label} · {size.dims}</span></legend>
          <button type="button" onClick={() => setGuide(true)} className="flex items-center gap-1.5 text-xs uppercase tracking-[0.15em] link-underline"><Ruler size={14} /> Size guide</button>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {sizes.map((s) => (
            <button type="button" key={s.id} onClick={() => setSizeId(s.id)} aria-pressed={s.id === sizeId}
              className={`border px-3 py-3 text-left transition ${s.id === sizeId ? "border-ink" : "border-neutral-200 hover:border-neutral-400"}`}>
              <span className="block text-sm">{s.label}</span>
              <span className="block text-[11px] text-neutral-500">{s.dims}</span>
              <span className="mt-1 block text-xs text-neutral-700">{formatRs(product.discountPct ? s.price * (1 - product.discountPct / 100) : s.price)}</span>
            </button>
          ))}
        </div>
      </fieldset>

      {/* Colour */}
      <fieldset className="mt-7">
        <legend className="mb-3 text-sm">Frame colour: <span className="text-neutral-500">{colour.name}{colour.surcharge ? ` (+${formatRs(colour.surcharge)})` : ""}</span></legend>
        <div className="flex gap-3">
          {colours.map((c) => (
            <button type="button" key={c.id} onClick={() => setColourId(c.id)} aria-label={c.name} aria-pressed={c.id === colourId} title={c.name}
              className={`grid h-10 w-10 place-items-center rounded-full border-2 ${c.id === colourId ? "border-ink" : "border-transparent"}`}>
              <span className="h-7 w-7 rounded-full border border-black/10" style={{ background: c.hex }} />
            </button>
          ))}
        </div>
      </fieldset>

      {/* Personalisation */}
      {personalised && (
        <section className="mt-8 border border-neutral-200 bg-cream/60 p-5" aria-labelledby="personalise">
          <div className="flex items-center justify-between">
            <h2 id="personalise" className="text-xs uppercase tracking-[0.2em]">Personalise it</h2>
            <span className="text-xs text-neutral-500">{uploaded}/{product.photoSlots} photo{product.photoSlots > 1 ? "s" : ""}</span>
          </div>
          <div className={`mt-4 grid gap-3 ${product.photoSlots === 1 ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-4"}`}>
            {photos.map((ph, i) => (
              <PhotoDropzone key={i} index={i} photo={ph} compact={product.photoSlots > 2} onChange={(p) => setPhotos((arr) => arr.map((x, j) => (j === i ? p : x)))} />
            ))}
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-neutral-500">JPG, PNG or HEIC · original photos give the best print. You can also add photos later at checkout.</p>

          {product.textFields.length > 0 && (
            <div className="mt-5 space-y-3">
              {product.textFields.map((f) => (
                <label key={f} className="block">
                  <span className="mb-1 block text-xs text-neutral-600">{TEXT_FIELD_LABELS[f]}</span>
                  <input value={text[f] ?? ""} onChange={(e) => setText({ ...text, [f]: e.target.value })} placeholder={PLACEHOLDERS[f]}
                    className="w-full border border-neutral-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-ink" />
                </label>
              ))}
            </div>
          )}
          <label className="mt-3 block">
            <span className="mb-1 block text-xs text-neutral-600">Notes for our designer <span className="text-neutral-400">(optional)</span></span>
            <textarea rows={2} value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="e.g. Remove the person in the background, make it black & white…"
              className="w-full border border-neutral-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-ink" />
          </label>
          <p className="mt-4 flex items-start gap-2 text-xs text-neutral-600"><ShieldCheck size={15} className="mt-0.5 shrink-0 text-sage-deep" />We'll send you a digital proof on WhatsApp or email. Nothing is printed until you approve it.</p>
        </section>
      )}

      <div className="mt-7 flex gap-3">
        <div className="inline-flex items-center border">
          <button type="button" className="px-4 py-4" onClick={() => setQty(Math.max(1, qty - 1))} aria-label="Decrease quantity"><Minus size={15} /></button>
          <span className="w-8 text-center">{qty}</span>
          <button type="button" className="px-4 py-4" onClick={() => setQty(qty + 1)} aria-label="Increase quantity"><Plus size={15} /></button>
        </div>
        <button type="button" onClick={addToCart} className="btn-primary flex-1">Add to cart · {formatRs(price * qty)}</button>
      </div>

      <ul className="mt-6 space-y-2 text-sm text-neutral-600">
        {personalised && <li className="flex items-center gap-2"><Sparkles size={15} className="text-blush" />Proof within 24 hours · printed in 2–3 days after approval</li>}
        <li className="flex items-center gap-2"><Check size={15} className="text-sage-deep" />Island-wide delivery · cash on delivery available</li>
      </ul>

      <FrameSizeGuide open={guide} onClose={() => setGuide(false)} sizeIds={product.sizePrices.map((s) => s.sizeId)} />
    </div>
  );
}
