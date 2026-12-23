"use client";
import { useId } from "react";
import { Ruler } from "lucide-react";
import { frameTypeRangeAt, sizeDims, type ProductDto } from "@/shared/catalog";
import { previewUnitPrice } from "@/shared/pricing-display";
import { formatLkr } from "@/shared/format";
import { frameTypesAt, type ItemChoice, type ResolvedItem } from "../configurator-items";

type Props = {
  readonly product: ProductDto;
  readonly choice: ItemChoice;
  readonly resolved: ResolvedItem | null;
  readonly onChange: (patch: Partial<ItemChoice>) => void;
  readonly onGuide: () => void;
};

const plus = (cents: number) => (cents ? ` (+${formatLkr(cents)})` : "");

/** Size, colour and frame type for one item. */
export function ItemOptions({ product, choice, resolved, onChange, onGuide }: Props) {
  const id = useId();
  const size = resolved?.size;
  const colour = resolved?.colour;
  const frameType = resolved?.frameType ?? null;
  const frameTypes = frameTypesAt(product, choice.sizeId);
  return (
    <>
      <div>
        <div className="mb-3 flex items-center justify-between gap-4">
          <p id={`${id}-size`} className="text-sm">Frame size: <span className="text-stone">{size ? `${size.label} · ${sizeDims(size)}` : "Unavailable"}</span></p>
          <button type="button" onClick={onGuide} className="flex min-h-10 shrink-0 items-center gap-1.5 text-xs uppercase tracking-[0.15em] link-underline"><Ruler size={14} /> Size guide</button>
        </div>
        <div role="radiogroup" aria-labelledby={`${id}-size`} className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {product.sizes.map((s) => (
            <button type="button" role="radio" key={s.id} onClick={() => onChange({ sizeId: s.id })} aria-checked={s.id === choice.sizeId}
              className={`border px-3 py-3 text-left transition ${s.id === choice.sizeId ? "border-ink ring-1 ring-ink" : "border-stone/40 hover:border-stone"}`}>
              <span className="block text-sm">{s.label}</span>
              <span className="block text-[11px] text-stone">{sizeDims(s)}</span>
              {/* The cheapest frame type is included, as on the product card's From price. */}
              <span className="mt-1 block text-xs text-ink">{formatLkr(previewUnitPrice(s.priceCents, 0, frameTypeRangeAt(product.frameTypes, s.id)?.min ?? 0, product.discountPct).price)}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="mt-7">
        <p id={`${id}-colour`} className="mb-3 text-sm">Frame colour: <span className="text-stone">{colour ? `${colour.name}${plus(colour.surchargeCents)}` : "Unavailable"}</span></p>
        <div role="radiogroup" aria-labelledby={`${id}-colour`} className="flex flex-wrap gap-3">
          {product.colours.map((c) => (
            <button type="button" role="radio" key={c.id} onClick={() => onChange({ colourId: c.id })} aria-checked={c.id === choice.colourId}
              aria-label={`${c.name}${c.surchargeCents ? `, plus ${formatLkr(c.surchargeCents)}` : ""}`} title={c.name}
              className={`grid h-11 w-11 place-items-center rounded-full border-2 ${c.id === choice.colourId ? "border-ink" : "border-transparent hover:border-stone"}`}>
              <span className="h-8 w-8 rounded-full border border-black/15" style={{ background: c.hex }} />
            </button>
          ))}
        </div>
      </div>

      {product.frameTypes.length > 0 && (
        <div className="mt-7">
          <p id={`${id}-frame-type`} className="mb-3 text-sm">Frame type: <span className="text-stone">{frameType ? `${frameType.name}${plus(frameType.priceCents)}` : "Unavailable in this size"}</span></p>
          <div role="radiogroup" aria-labelledby={`${id}-frame-type`} className="grid gap-3 sm:grid-cols-2">
            {frameTypes.map((t) => (
              <button type="button" role="radio" key={t.id} onClick={() => onChange({ frameTypeId: t.id })} aria-checked={t.id === frameType?.id}
                className={`border px-3 py-3 text-left transition ${t.id === frameType?.id ? "border-ink ring-1 ring-ink" : "border-stone/40 hover:border-stone"}`}>
                <span className="flex items-baseline justify-between gap-3 text-sm">{t.name}<span className="shrink-0 text-xs text-ink">{t.priceCents ? `+${formatLkr(t.priceCents)}` : "Included"}</span></span>
                {t.description && <span className="mt-1 block text-[11px] leading-snug text-stone">{t.description}</span>}
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
