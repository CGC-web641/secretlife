"use client";
import { useId } from "react";
import { PhotoDropzone, type UploadTarget } from "@/features/uploads";
import { TEXT_FIELD_LABELS, type ProductDto, type TextField } from "@/shared/catalog";
import type { ItemChoice, ResolvedItem } from "../configurator-items";

const PLACEHOLDERS: Record<TextField, string> = {
  names: "e.g. Nethmi & Kasun", date: "e.g. 12 June 2021", message: "e.g. Five years, a lifetime to go", title: "e.g. Happy 25th Birthday",
};
const MAX_LENGTH: Record<TextField, number> = { names: 60, date: 40, message: 120, title: 80 };

/** Photo grid columns by number of upload slots: 1–2 slots stay large; 3+ go 2 × 2 on phones and one row on larger screens. */
const slotGrid = (n: number) => (n <= 2 ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-2 sm:grid-cols-4");

type Props = {
  readonly product: ProductDto;
  readonly choice: ItemChoice;
  readonly resolved: ResolvedItem | null;
  readonly onChange: (patch: Partial<ItemChoice>) => void;
};

/** Photos, text and designer notes for one personalised item. */
export function ItemPersonalise({ product, choice, resolved, onChange }: Props) {
  const id = useId();
  const uploaded = choice.photos.filter(Boolean).length;
  const size = resolved?.size;
  // The server checks each photo against the print size chosen when it was uploaded.
  const target: UploadTarget = { purpose: "photo", owner: { type: "cart" }, ...(size ? { printSize: { widthIn: size.widthIn, heightIn: size.heightIn } } : {}) };
  return (
    <section className="mt-8 border border-line bg-paper p-4 sm:p-5" aria-labelledby={`${id}-personalise`}>
      <div className="flex items-center justify-between">
        <h3 id={`${id}-personalise`} className="text-xs uppercase tracking-[0.2em]">Personalise it</h3>
        <span className="text-xs text-stone">{uploaded}/{product.photoSlots} photo{product.photoSlots > 1 ? "s" : ""}</span>
      </div>
      <div className={`mt-4 grid gap-3 ${slotGrid(product.photoSlots)}`}>
        {choice.photos.map((ph, i) => (
          <PhotoDropzone key={i} index={i} photo={ph} compact={product.photoSlots > 2} target={target}
            onChange={(p) => onChange({ photos: choice.photos.map((x, j) => (j === i ? p : x)) })} />
        ))}
      </div>
      <p className="mt-3 text-[11px] leading-relaxed text-stone">JPG, PNG or HEIC. Original photos give the best print. You can also add photos later at checkout.</p>

      {product.textFields.length > 0 && (
        <div className="mt-5 space-y-3">
          {product.textFields.map((f) => (
            <label key={f} className="block">
              <span className="mb-1 block text-xs text-stone">{TEXT_FIELD_LABELS[f]}</span>
              <input value={choice.text[f] ?? ""} maxLength={MAX_LENGTH[f]} onChange={(e) => onChange({ text: { ...choice.text, [f]: e.target.value } })} placeholder={PLACEHOLDERS[f]}
                className="w-full border border-stone/40 bg-paper px-3 py-2.5 text-sm outline-none focus:border-ink" />
            </label>
          ))}
        </div>
      )}
      <label className="mt-3 block">
        <span className="mb-1 block text-xs text-stone">Notes for our designer <span className="text-stone">(optional)</span></span>
        <textarea rows={2} maxLength={500} value={choice.instructions} onChange={(e) => onChange({ instructions: e.target.value })} placeholder="e.g. Remove the person in the background, make it black & white…"
          className="w-full border border-stone/40 bg-paper px-3 py-2.5 text-sm outline-none focus:border-ink" />
      </label>
    </section>
  );
}
