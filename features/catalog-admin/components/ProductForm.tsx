"use client";
import Image from "next/image";
import { X } from "lucide-react";
import { Toggle } from "@/components/ui/admin";
import { CATEGORY_OF_KIND, sizeDims, TEXT_FIELDS, TEXT_FIELD_LABELS, type AdminCategoryDto, type AdminOptionsDto, type ImageLibraryItemDto, type ProductKind } from "@/shared/catalog";
import { formatLkr } from "@/shared/format";
import { LIMITS } from "@/shared/schemas/catalog";
import type { ProductDraft } from "./product-draft";
import { ProductCategory } from "./ProductCategory";
import { FieldError, SeoFields, SlugChangeNotice, slugify } from "./seo-fields";
import { CatalogImageUpload } from "./CatalogImageUpload";
import { StockFields } from "./StockFields";

type Props = {
  p: ProductDraft; set: (p: ProductDraft) => void; readOnly: boolean; err: (field: string) => string | undefined;
  categories: readonly AdminCategoryDto[]; options: AdminOptionsDto; library: readonly ImageLibraryItemDto[];
};
const toggleIn = <T,>(arr: readonly T[], v: T): T[] => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

/** Moves the draft to the other main category; the subcategories it had there no longer apply. */
function withKind(p: ProductDraft, kind: ProductKind, categories: readonly AdminCategoryDto[]): ProductDraft {
  const wallArt = kind === "wall_art";
  const fits = (id: string) => categories.some((c) => c.id === id && c.type === CATEGORY_OF_KIND[kind]);
  return { ...p, kind, photoSlots: wallArt ? 0 : Math.max(1, p.photoSlots), textFields: wallArt ? [] : p.textFields, categoryIds: p.categoryIds.filter(fits) };
}

/** The product editor. Publishing (status Active) needs an image, a size, a colour and an 80-character description. */
export function ProductForm({ p, set, readOnly, err, categories, options, library }: Props) {
  const personalised = p.kind === "personalised";
  return (
    <fieldset disabled={readOnly} className="space-y-8">
      <ProductCategory kind={p.kind} onKind={(kind) => { if (kind !== p.kind) set(withKind(p, kind, categories)); }} categories={categories} selected={p.categoryIds} active={p.status === "active"} onChange={(categoryIds) => set({ ...p, categoryIds })} error={err("categoryIds")} />
      <BasicInfo {...{ p, set, err, readOnly }} />
      {personalised ? <Personalisation {...{ p, set, err }} /> : <StockFields {...{ p, set, err }} />}
      <Images {...{ p, set, err, library }} />
      <SizesAndColours {...{ p, set, err, options }} />
      <Section title="Special offer">
        <div className="flex flex-wrap items-center gap-4 rounded-lg border p-3">
          <Toggle label="Show in Special Offers" checked={p.discountPct !== null} disabled={readOnly} onChange={(v) => set({ ...p, discountPct: v ? 15 : null, discountEnds: v ? p.discountEnds : "" })} />
          <div className="flex-1"><p className="text-sm font-medium">Show in “Special Offers”</p><p className="text-xs text-neutral-600">Discount applies to every size</p></div>
          {p.discountPct !== null && <>
            <div className="flex items-center gap-2"><input type="number" min={1} max={90} aria-label="Discount percentage" className="input !py-1.5 w-20" value={p.discountPct} onChange={(e) => set({ ...p, discountPct: Math.min(90, Math.max(1, Math.round(+e.target.value) || 1)) })} /><span className="text-sm">% off</span></div>
            <label className="flex items-center gap-2 text-sm">Ends <input type="date" className="input !py-1.5" value={p.discountEnds} onChange={(e) => set({ ...p, discountEnds: e.target.value })} /></label>
          </>}
        </div>
        <FieldError id="pf-discount-err" message={err("details.discountPct") ?? err("details.discountEndsAt")} />
      </Section>
      <Section title="Search engine listing">
        <div className="rounded-lg border p-4">
          <p className="break-all text-xs text-neutral-600">secretlife.lk › products › {p.slug || slugify(p.name) || "product-handle"}</p>
          {/* Same title format as the product page's generateMetadata. */}
          <p className="mt-1 text-[17px] text-[#1a0dab]">{p.seoTitle || `${p.name || "Product name"} — ${personalised ? "Custom Photo Frame Sri Lanka" : "Framed Print"}`} | Secret Life</p>
          <p className="mt-1 line-clamp-2 text-sm text-neutral-700">{p.seoDescription || p.description || "Product description will appear here in Google results."}</p>
        </div>
        <div className="mt-3"><label htmlFor="pf-slug" className="label">URL handle</label><input id="pf-slug" className="input" value={p.slug} aria-describedby="pf-slug-err" onChange={(e) => set({ ...p, slug: slugify(e.target.value) })} />
          <FieldError id="pf-slug-err" message={err("details.slug")} /><SlugChangeNotice live={p.live} saved={p.savedSlug} current={p.slug} base="/products/" /></div>
        <div className="mt-4"><SeoFields idPrefix="pf" title={p.seoTitle} description={p.seoDescription} onChange={({ title, description }) => set({ ...p, seoTitle: title, seoDescription: description })} errors={{ title: err("details.seoTitle"), description: err("details.seoDescription") }} /></div>
      </Section>
    </fieldset>
  );
}

function BasicInfo({ p, set, err, readOnly }: Pick<Props, "p" | "set" | "err" | "readOnly">) {
  return (
    <Section title="Basic information">
      <div className="grid gap-4 md:grid-cols-2">
        <div className="md:col-span-2"><label htmlFor="pf-name" className="label">Product name</label><input id="pf-name" className="input" value={p.name} aria-describedby="pf-name-err" onChange={(e) => set({ ...p, name: e.target.value, slug: p.id ? p.slug : slugify(e.target.value) })} placeholder="e.g. Birthday Memory Frame" /><FieldError id="pf-name-err" message={err("details.name")} /></div>
        <div className="md:col-span-2">
          <div className="flex items-baseline justify-between"><label htmlFor="pf-desc" className="label">Description</label><span className={`text-xs tabular-nums ${p.description.trim().length < LIMITS.description.min ? "text-amber-700" : "text-neutral-600"}`}>{p.description.trim().length}/{LIMITS.description.min}+</span></div>
          <textarea id="pf-desc" rows={3} className="input" maxLength={LIMITS.description.max} value={p.description} aria-describedby="pf-desc-err" onChange={(e) => set({ ...p, description: e.target.value })} />
          <FieldError id="pf-desc-err" message={err("details.description")} />
        </div>
        <div><label htmlFor="pf-included" className="label">What&apos;s included <span className="font-normal text-neutral-600">(one per line, up to 8)</span></label><textarea id="pf-included" rows={4} className="input" value={p.included} aria-describedby="pf-included-err" onChange={(e) => set({ ...p, included: e.target.value })} /><FieldError id="pf-included-err" message={err("details.included")} /></div>
        <div className="space-y-3">
          <div><label htmlFor="pf-status" className="label">Status</label><select id="pf-status" className="input" value={p.status} onChange={(e) => set({ ...p, status: e.target.value === "active" ? "active" : "draft" })}><option value="active">Active (visible)</option><option value="draft">Draft (hidden)</option></select></div>
          <div className="flex items-center justify-between gap-3 rounded-lg border p-3"><div><p className="text-sm font-medium">New arrival</p><p className="text-xs text-neutral-600">Show on the home page</p></div><Toggle label="New arrival" checked={p.isNew} disabled={readOnly} onChange={(v) => set({ ...p, isNew: v })} /></div>
        </div>
      </div>
    </Section>
  );
}

function Personalisation({ p, set, err }: Pick<Props, "p" | "set" | "err">) {
  return (
    <Section title="Customer personalisation">
      <div className="grid gap-4 md:grid-cols-[180px_1fr]">
        <div><label htmlFor="pf-photos" className="label">Photos required</label><input id="pf-photos" type="number" min={1} max={12} className="input" value={p.photoSlots} onChange={(e) => set({ ...p, photoSlots: Math.min(12, Math.max(1, Math.round(+e.target.value) || 1)) })} />
          <p className="mt-1 text-xs text-neutral-600">Upload boxes shown to the customer</p><FieldError id="pf-photos-err" message={err("details.photoSlots")} /></div>
        <div><p className="label">Text fields the customer fills in</p>
          <div className="grid gap-2 sm:grid-cols-2">{TEXT_FIELDS.map((f) => (
            <label key={f} className="flex items-center gap-2 rounded-lg border px-3 py-2.5 text-sm"><input className="h-4 w-4 accent-ink" type="checkbox" checked={p.textFields.includes(f)} onChange={() => set({ ...p, textFields: toggleIn(p.textFields, f) })} />{TEXT_FIELD_LABELS[f]}</label>
          ))}</div>
        </div>
      </div>
    </Section>
  );
}

function Images({ p, set, err, library }: Pick<Props, "p" | "set" | "err" | "library">) {
  const available = library.filter((x) => !p.images.some((i) => i.uploadId === x.uploadId));
  return (
    <Section title={p.kind === "personalised" ? "Sample / template images" : "Images"}>
      <div className="flex flex-wrap gap-3">
        {p.images.map((img, i) => (
          <div key={img.uploadId} className="w-[104px]">
            <div className="relative h-32 w-[104px] overflow-hidden rounded-lg bg-cream">
              <Image src={img.url} alt="" fill sizes="104px" className="object-cover" />
              {i === 0 && <span className="badge absolute left-1 top-1 bg-white text-[10px]">Main</span>}
              <button type="button" onClick={() => set({ ...p, images: p.images.filter((_, j) => j !== i) })} className="absolute right-1 top-1 grid h-8 w-8 place-items-center rounded-full bg-white shadow" aria-label={`Remove image ${i + 1}`}><X size={14} /></button>
            </div>
            <input aria-label={`Image ${i + 1} description (alt text)`} className="input mt-1 !px-2 !py-1 text-xs" maxLength={LIMITS.alt.max} value={img.alt} onChange={(e) => set({ ...p, images: p.images.map((x, j) => (j === i ? { ...x, alt: e.target.value } : x)) })} />
            <FieldError id={`pf-img-${i}-err`} message={err(`images.${i}.alt`) ?? err(`images.${i}.uploadId`)} />
          </div>
        ))}
        <label className="grid h-32 w-[180px] content-center gap-1 rounded-lg border-2 border-dashed border-neutral-400 p-2 text-xs text-neutral-600">
          Add from library
          <select className="input !py-1 text-xs" value="" onChange={(e) => { const x = available.find((a) => a.uploadId === e.target.value); if (x) set({ ...p, images: [...p.images, { uploadId: x.uploadId, url: x.url, alt: p.name || x.name }] }); }}>
            <option value="">Choose an image…</option>
            {available.map((x) => <option key={x.uploadId} value={x.uploadId}>{x.name}</option>)}
          </select>
        </label>
      </div>
      <div className="mt-3"><CatalogImageUpload purpose="product_image" /></div>
      <p className="mt-2 text-xs text-neutral-600">Use 4:5 mockups of the frame on a wall. The second image shows on hover in the store. Describe each image for screen readers (5–125 characters).</p>
      <FieldError id="pf-images-err" message={err("images")} />
    </Section>
  );
}

function SizesAndColours({ p, set, err, options }: Pick<Props, "p" | "set" | "err" | "options">) {
  return (
    <>
      <Section title="Sizes & prices">
        <div className="relative overflow-x-auto rounded-lg border">
          <table className="w-full min-w-[520px] text-sm">
            <thead className="bg-neutral-50 text-left text-xs text-neutral-600"><tr><th className="w-10 px-3 py-2"><span className="sr-only">Offered</span></th><th className="px-3 py-2">Size</th><th className="px-3 py-2">Dimensions</th><th className="px-3 py-2">Default price</th><th className="px-3 py-2">Selling price (Rs)</th></tr></thead>
            <tbody className="divide-y">
              {options.sizes.filter((s) => s.active || p.sizes.some((x) => x.sizeId === s.id)).map((s) => {
                const row = p.sizes.find((x) => x.sizeId === s.id);
                return (
                  <tr key={s.id} className={row ? "" : "text-neutral-500"}>
                    <td className="px-3 py-2"><input type="checkbox" className="h-4 w-4 accent-ink" aria-label={`Offer ${s.label}`} checked={!!row} onChange={() => set({ ...p, sizes: row ? p.sizes.filter((x) => x.sizeId !== s.id) : [...p.sizes, { sizeId: s.id, price: s.basePriceCents / 100 }] })} /></td>
                    <td className="px-3 py-2 font-medium">{s.label}{!s.active && <span className="ml-1 text-xs text-amber-700">(inactive)</span>}</td><td className="px-3 py-2">{sizeDims(s)}</td><td className="px-3 py-2 tabular-nums">{formatLkr(s.basePriceCents)}</td>
                    <td className="px-3 py-2"><input type="number" min={1} step={0.01} aria-label={`${s.label} selling price`} disabled={!row} className="input !py-1.5 w-32" value={row?.price ?? ""} onChange={(e) => set({ ...p, sizes: p.sizes.map((x) => (x.sizeId === s.id ? { ...x, price: +e.target.value } : x)) })} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <FieldError id="pf-sizes-err" message={err("sizes")} />
      </Section>
      <Section title="Frame colours offered">
        <div className="flex flex-wrap gap-2">{options.colours.filter((c) => c.active || p.colourIds.includes(c.id)).map((c) => {
          const on = p.colourIds.includes(c.id);
          return (
            <button type="button" key={c.id} onClick={() => set({ ...p, colourIds: toggleIn(p.colourIds, c.id) })} aria-pressed={on} className={`flex items-center gap-2 rounded-full border px-3 py-2 text-sm ${on ? "border-ink" : "border-neutral-300 text-neutral-500"}`}>
              <span className="h-4 w-4 rounded-full border" style={{ background: c.hex }} aria-hidden />{c.name}{c.surchargeCents > 0 && <span className="text-xs text-neutral-600">+{formatLkr(c.surchargeCents)}</span>}
            </button>
          );
        })}</div>
        <FieldError id="pf-colours-err" message={err("colourIds")} />
      </Section>
      <FrameTypesOffered {...{ p, set, err, options }} />
    </>
  );
}

/**
 * Frame types the customer chooses from (prices are set per size in Sizes & Frames). When any is
 * ticked, a size can only be bought if a ticked type has a price for it, so each chip says where it's priced.
 */
function FrameTypesOffered({ p, set, err, options }: Pick<Props, "p" | "set" | "err" | "options">) {
  const types = options.frameTypes.filter((t) => t.active || p.frameTypeIds.includes(t.id));
  if (types.length === 0) return null;
  const chosen = new Set(p.sizes.map((s) => s.sizeId));
  return (
    <Section title="Frame types offered">
      <p className="mb-2 text-xs text-neutral-600">Optional. If you tick any, customers must pick one, and its price for the chosen size is added.</p>
      <div className="flex flex-wrap gap-2">{types.map((t) => {
        const on = p.frameTypeIds.includes(t.id);
        const prices = t.prices.filter((x) => chosen.has(x.sizeId)).map((x) => x.priceCents);
        const range = prices.length === 0 ? null : Math.min(...prices) === Math.max(...prices) ? `+${formatLkr(Math.min(...prices))}` : `+${formatLkr(Math.min(...prices))}–${formatLkr(Math.max(...prices))}`;
        return (
          <button type="button" key={t.id} onClick={() => set({ ...p, frameTypeIds: toggleIn(p.frameTypeIds, t.id) })} aria-pressed={on} className={`flex items-center gap-2 rounded-full border px-3 py-2 text-sm ${on ? "border-ink" : "border-neutral-300 text-neutral-500"}`}>
            {t.name}{!t.active && <span className="text-xs text-amber-700">(inactive)</span>}
            {range ? <span className="text-xs text-neutral-600">{range}</span> : <span className="text-xs text-amber-700">no price for these sizes</span>}
          </button>
        );
      })}</div>
      <FieldError id="pf-frame-types-err" message={err("frameTypeIds")} />
    </Section>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section><h3 className="mb-3 text-sm font-semibold">{title}</h3>{children}</section>;
}
