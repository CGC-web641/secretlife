"use client";
import { useState } from "react";
import { Check, Minus, Plus, Ruler, ShieldCheck, Sparkles } from "lucide-react";
import { useCart } from "@/features/cart";
import { FrameSizeGuide } from "@/features/catalog";
import { PhotoDropzone, type UploadedPhoto, type UploadTarget } from "@/features/uploads";
import { sizeDims, TEXT_FIELD_LABELS, type ProductDto, type StockDto, type TextField } from "@/shared/catalog";
import { MAX_QTY, previewLine, previewUnitPrice } from "@/shared/pricing-display";
import { formatLkr } from "@/shared/format";

const PLACEHOLDERS: Record<TextField, string> = {
  names: "e.g. Nethmi & Kasun", date: "e.g. 12 June 2021", message: "e.g. Five years, a lifetime to go", title: "e.g. Happy 25th Birthday",
};
const MAX_LENGTH: Record<TextField, number> = { names: 60, date: 40, message: 120, title: 80 };

/** Photo grid columns by number of upload slots: 1–2 slots stay large; 3+ go 2 × 2 on phones and one row on larger screens. */
const slotGrid = (n: number) => (n <= 2 ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-2 sm:grid-cols-4");

/** Size, colour and personalisation picker. Prices are integer cents from the server; checkout re-prices everything. */
export function ProductConfigurator({ product }: { product: ProductDto }) {
  const { sizes, colours } = product;
  const [sizeId, setSizeId] = useState(sizes[0]?.id ?? "");
  const [colourId, setColourId] = useState(colours[0]?.id ?? "");
  const [qty, setQty] = useState(1);
  const [photos, setPhotos] = useState<(UploadedPhoto | null)[]>(() => Array(product.photoSlots).fill(null));
  const [text, setText] = useState<Partial<Record<TextField, string>>>({});
  const [instructions, setInstructions] = useState("");
  const [guide, setGuide] = useState(false);
  const { add } = useCart();

  const size = sizes.find((s) => s.id === sizeId);
  const colour = colours.find((c) => c.id === colourId);
  // Instant display price (the pricing engine's mirror); checkout re-prices everything on the server.
  const priced = { sizePriceCents: size?.priceCents ?? 0, colourSurchargeCents: colour?.surchargeCents ?? 0, discountPct: product.discountPct };
  const { base, price } = previewUnitPrice(priced.sizePriceCents, priced.colourSurchargeCents, priced.discountPct);
  const lineTotal = previewLine({ ...priced, qty }).lineTotalCents;
  const maxQty = Math.min(MAX_QTY, product.stock?.quantity ?? MAX_QTY);
  const purchasable = product.available && size !== undefined && colour !== undefined;
  const personalised = product.kind === "personalised";
  const uploaded = photos.filter(Boolean).length;
  // The server checks each photo against the print size chosen when it was uploaded.
  const photoTarget: UploadTarget = { purpose: "photo", owner: { type: "cart" }, ...(size ? { printSize: { widthIn: size.widthIn, heightIn: size.heightIn } } : {}) };

  const addToCart = () => {
    if (!size || !colour) return;
    add({
      productId: product.id, sizeId: size.id, colourId: colour.id, ...priced,
      slug: product.slug, name: product.name, image: product.images[0]?.url ?? "", kind: product.kind,
      sizeLabel: `${size.label} · ${sizeDims(size)}`, colourName: colour.name, colourHex: colour.hex,
      qty, photoSlots: product.photoSlots, textFields: [...product.textFields], photos, personalisation: text, instructions,
    });
    setPhotos(Array(product.photoSlots).fill(null)); setText({}); setInstructions(""); setQty(1);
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

      {/* Size */}
      <div className="mt-8">
        <div className="mb-3 flex items-center justify-between gap-4">
          <p id="size-label" className="text-sm">Frame size: <span className="text-stone">{size ? `${size.label} · ${sizeDims(size)}` : "Unavailable"}</span></p>
          <button type="button" onClick={() => setGuide(true)} className="flex min-h-10 shrink-0 items-center gap-1.5 text-xs uppercase tracking-[0.15em] link-underline"><Ruler size={14} /> Size guide</button>
        </div>
        <div role="radiogroup" aria-labelledby="size-label" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {sizes.map((s) => (
            <button type="button" role="radio" key={s.id} onClick={() => setSizeId(s.id)} aria-checked={s.id === sizeId}
              className={`border px-3 py-3 text-left transition ${s.id === sizeId ? "border-ink ring-1 ring-ink" : "border-stone/40 hover:border-stone"}`}>
              <span className="block text-sm">{s.label}</span>
              <span className="block text-[11px] text-stone">{sizeDims(s)}</span>
              <span className="mt-1 block text-xs text-ink">{formatLkr(previewUnitPrice(s.priceCents, 0, product.discountPct).price)}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Colour */}
      <div className="mt-7">
        <p id="colour-label" className="mb-3 text-sm">Frame colour: <span className="text-stone">{colour ? `${colour.name}${colour.surchargeCents ? ` (+${formatLkr(colour.surchargeCents)})` : ""}` : "Unavailable"}</span></p>
        <div role="radiogroup" aria-labelledby="colour-label" className="flex flex-wrap gap-3">
          {colours.map((c) => (
            <button type="button" role="radio" key={c.id} onClick={() => setColourId(c.id)} aria-checked={c.id === colourId}
              aria-label={`${c.name}${c.surchargeCents ? `, plus ${formatLkr(c.surchargeCents)}` : ""}`} title={c.name}
              className={`grid h-11 w-11 place-items-center rounded-full border-2 ${c.id === colourId ? "border-ink" : "border-transparent hover:border-stone"}`}>
              <span className="h-8 w-8 rounded-full border border-black/15" style={{ background: c.hex }} />
            </button>
          ))}
        </div>
      </div>

      {/* Personalisation */}
      {personalised && (
        <section className="mt-8 border border-line bg-paper p-4 sm:p-5" aria-labelledby="personalise">
          <div className="flex items-center justify-between">
            <h2 id="personalise" className="text-xs uppercase tracking-[0.2em]">Personalise it</h2>
            <span className="text-xs text-stone">{uploaded}/{product.photoSlots} photo{product.photoSlots > 1 ? "s" : ""}</span>
          </div>
          <div className={`mt-4 grid gap-3 ${slotGrid(product.photoSlots)}`}>
            {photos.map((ph, i) => (
              <PhotoDropzone key={i} index={i} photo={ph} compact={product.photoSlots > 2} target={photoTarget} onChange={(p) => setPhotos((arr) => arr.map((x, j) => (j === i ? p : x)))} />
            ))}
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-stone">JPG, PNG or HEIC. Original photos give the best print. You can also add photos later at checkout.</p>

          {product.textFields.length > 0 && (
            <div className="mt-5 space-y-3">
              {product.textFields.map((f) => (
                <label key={f} className="block">
                  <span className="mb-1 block text-xs text-stone">{TEXT_FIELD_LABELS[f]}</span>
                  <input value={text[f] ?? ""} maxLength={MAX_LENGTH[f]} onChange={(e) => setText({ ...text, [f]: e.target.value })} placeholder={PLACEHOLDERS[f]}
                    className="w-full border border-stone/40 bg-paper px-3 py-2.5 text-sm outline-none focus:border-ink" />
                </label>
              ))}
            </div>
          )}
          <label className="mt-3 block">
            <span className="mb-1 block text-xs text-stone">Notes for our designer <span className="text-stone">(optional)</span></span>
            <textarea rows={2} maxLength={500} value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="e.g. Remove the person in the background, make it black & white…"
              className="w-full border border-stone/40 bg-paper px-3 py-2.5 text-sm outline-none focus:border-ink" />
          </label>
          <p className="mt-4 flex items-start gap-2 text-xs text-stone"><ShieldCheck size={15} className="mt-0.5 shrink-0 text-sage-deep" />We&apos;ll send you a digital proof on WhatsApp or email. Nothing is printed until you approve it.</p>
        </section>
      )}

      <div className="mt-7 flex gap-3">
        <div className="inline-flex items-center border">
          <button type="button" className="grid h-full w-11 place-items-center" onClick={() => setQty(Math.max(1, qty - 1))} aria-label="Decrease quantity"><Minus size={15} /></button>
          <span className="w-8 text-center" aria-live="polite" aria-label={`Quantity ${qty}`}>{qty}</span>
          <button type="button" className="grid h-full w-11 place-items-center" onClick={() => setQty(Math.min(maxQty, qty + 1))} disabled={qty >= maxQty} aria-label="Increase quantity"><Plus size={15} /></button>
        </div>
        {purchasable
          ? <button type="button" onClick={addToCart} className="btn-primary flex-1 px-2 text-[11px] tracking-[0.06em] sm:px-4 sm:text-xs sm:tracking-[0.22em]">Add to cart · <span className="ml-1.5 whitespace-nowrap normal-case">{formatLkr(lineTotal)}</span></button>
          : <p className="flex flex-1 items-center justify-center border border-stone/40 px-4 text-sm text-stone" role="status">Currently unavailable</p>}
      </div>

      {purchasable && product.stock?.soldOut && <p className="mt-3 text-sm text-stone">You can keep this in your cart, but you can&apos;t check out with it until it&apos;s back in stock.</p>}

      <ul className="mt-6 space-y-2 text-sm text-stone">
        {personalised && <li className="flex items-center gap-2"><Sparkles size={15} className="shrink-0 text-burgundy" />Proof within 24 hours · printed in 2–3 days after approval</li>}
        <li className="flex items-center gap-2"><Check size={15} className="shrink-0 text-sage-deep" />Island-wide delivery · card or bank transfer</li>
      </ul>

      <FrameSizeGuide open={guide} onClose={() => setGuide(false)} sizes={sizes} />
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
