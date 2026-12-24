"use client";
import { useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { PageHeader, Toggle } from "@/components/ui/admin";
import type { AdminOptionsDto, OptionSaveResultDto } from "@/shared/catalog";
import { formatLkr } from "@/shared/format";
import type { OptionKind, SaveAddOnInput, SaveFrameColourInput, SaveFrameSizeInput, SaveFrameTypeInput } from "@/shared/schemas/catalog";
import { FrameTypesSection, frameTypeRows, type FrameTypeRow } from "./FrameTypesSection";
import { SaveToast, toCents, toRupees, useCatalogSave, type CatalogAction } from "./save-status";

/** Size preview: one scale for width and height so the rectangle keeps the real proportions (largest size, 30 in, = 40 px). */
const PREVIEW_PX_PER_IN = 40 / 30;

type SizeRow = { key: string; id: string | null; label: string; widthIn: number; heightIn: number; price: number; active: boolean };
type ColourRow = { key: string; id: string | null; name: string; hex: string; surcharge: number; active: boolean };
type ExtraRow = { key: string; id: string | null; code: string; name: string; description: string; price: number; active: boolean };

export interface OptionsActions {
  readonly saveSize: CatalogAction<SaveFrameSizeInput, OptionSaveResultDto>;
  readonly saveColour: CatalogAction<SaveFrameColourInput, OptionSaveResultDto>;
  readonly saveFrameType: CatalogAction<SaveFrameTypeInput, OptionSaveResultDto>;
  readonly saveAddOn: CatalogAction<SaveAddOnInput, OptionSaveResultDto>;
  readonly deleteOption: CatalogAction<{ kind: OptionKind; id: string }, void>;
}

const sizeRows = (o: AdminOptionsDto): SizeRow[] => o.sizes.map((s) => ({ key: s.id, id: s.id, label: s.label, widthIn: s.widthIn, heightIn: s.heightIn, price: toRupees(s.basePriceCents), active: s.active }));
const colourRows = (o: AdminOptionsDto): ColourRow[] => o.colours.map((c) => ({ key: c.id, id: c.id, name: c.name, hex: c.hex, surcharge: toRupees(c.surchargeCents), active: c.active }));
const extraRows = (o: AdminOptionsDto): ExtraRow[] => o.addOns.map((a) => ({ key: a.id, id: a.id, code: a.code, name: a.name, description: a.description, price: toRupees(a.priceCents), active: a.active }));
/** New add-on codes come from the name ("Gift wrapping" → gift_wrapping); existing codes never change. */
const codeFrom = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40);

/** Rows that are new or differ from what the server sent. */
function changed<R extends { key: string; id: string | null }>(rows: readonly R[], original: readonly R[]): R[] {
  return rows.filter((r) => r.id === null || JSON.stringify(r) !== JSON.stringify(original.find((o) => o.key === r.key)));
}

/** The prices a frame type row sends: sizes with a price, in cents. */
const frameTypePrices = (t: FrameTypeRow) =>
  Object.entries(t.prices).flatMap(([sizeId, rupees]) => (rupees === null || Number.isNaN(rupees) ? [] : [{ sizeId, priceCents: toCents(rupees) }]));

/** "Sizes & Frames": shared print sizes, frame colours, frame types and checkout extras (owner edits; designers read). */
export function OptionsManager({ options, canEdit, actions }: { options: AdminOptionsDto; canEdit: boolean; actions: OptionsActions }) {
  const [sizes, setSizes] = useState(() => sizeRows(options));
  const [colours, setColours] = useState(() => colourRows(options));
  const [frameTypes, setFrameTypes] = useState(() => frameTypeRows(options));
  const [extras, setExtras] = useState(() => extraRows(options));
  const next = useRef(0);
  const newKey = () => `new-${(next.current += 1)}`;
  const patch = <T extends { key: string }>(set: React.Dispatch<React.SetStateAction<T[]>>) => (key: string, p: Partial<T>) => set((l) => l.map((x) => (x.key === key ? { ...x, ...p } : x)));
  const pSize = patch(setSizes), pColour = patch(setColours), pFrame = patch(setFrameTypes), pExtra = patch(setExtras);
  const { pending, status, run } = useCatalogSave();

  const save = () => {
    const affected = new Set<string>();
    const track = (p: Promise<Awaited<ReturnType<OptionsActions["saveSize"]>>>) => p.then((r) => { if (r.ok) r.data.affectedProducts.forEach((a) => affected.add(a.name)); return r; });
    run([
      ...changed(sizes, sizeRows(options)).map((s) => () => track(actions.saveSize({ id: s.id, label: s.label, widthIn: s.widthIn, heightIn: s.heightIn, basePriceCents: toCents(s.price), active: s.active }))),
      ...changed(colours, colourRows(options)).map((c) => () => track(actions.saveColour({ id: c.id, name: c.name, hex: c.hex, surchargeCents: toCents(c.surcharge), active: c.active }))),
      ...changed(frameTypes, frameTypeRows(options)).map((t) => () => track(actions.saveFrameType({ id: t.id, name: t.name, description: t.description, prices: frameTypePrices(t), active: t.active }))),
      ...changed(extras, extraRows(options)).map((a) => () => actions.saveAddOn({ id: a.id, code: a.code || codeFrom(a.name), name: a.name, description: a.description, priceCents: toCents(a.price), active: a.active })),
    ], () => (affected.size ? `no longer offered on: ${[...affected].join(", ")}` : undefined));
  };
  const remove = <T extends { key: string; id: string | null }>(kind: OptionKind, row: T, label: string, set: React.Dispatch<React.SetStateAction<T[]>>) => {
    if (row.id === null) { set((l) => l.filter((x) => x.key !== row.key)); return; }
    const id = row.id;
    if (window.confirm(`Delete ${label}? This can't be undone.`)) run([() => actions.deleteOption({ kind, id })]);
  };

  return (
    <>
      <PageHeader title="Sizes & Frames" subtitle="Shared options used by every product: print sizes, frame colours, frame types and checkout extras."
        actions={<><SaveToast status={status} />{canEdit && <button className="abtn-dark" onClick={save} disabled={pending}>{pending ? "Saving…" : "Save changes"}</button>}</>} />
      {!canEdit && <p className="mb-4 text-sm text-neutral-600">You can view these options. Only the owner can change them.</p>}

      <fieldset disabled={!canEdit || pending} className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        {/* SIZES */}
        <section className="card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 p-5">
            <div><h2 className="font-semibold">Frame sizes</h2><p className="text-xs text-neutral-600">Default price per size. Each product can override it.</p></div>
            {canEdit && <button className="abtn-light" onClick={() => setSizes([...sizes, { key: newKey(), id: null, label: "New size", widthIn: 10, heightIn: 12, price: 1000, active: false }])}><Plus size={15} /> Add size</button>}
          </div>
          <div className="relative overflow-x-auto">
          <table className="w-full min-w-[620px] text-sm">
            <thead className="bg-neutral-50 text-left text-xs uppercase tracking-wider text-neutral-600"><tr><th className="px-4 py-2.5">Name</th><th className="px-4 py-2.5">W × H (in)</th><th className="px-4 py-2.5">Default price (Rs)</th><th className="px-4 py-2.5">Preview</th><th className="px-4 py-2.5">Active</th><th className="px-4 py-2.5"><span className="sr-only">Delete</span></th></tr></thead>
            <tbody className="divide-y">
              {sizes.map((s) => (
                <tr key={s.key}>
                  <td className="px-4 py-2"><input aria-label="Size name" className="input min-w-24 !py-1.5" value={s.label} onChange={(e) => pSize(s.key, { label: e.target.value })} /></td>
                  <td className="px-4 py-2"><div className="flex items-center gap-1">
                    <input type="number" min={1} step={0.1} aria-label={`${s.label} width in inches`} className="input !py-1.5 w-[72px]" value={s.widthIn} onChange={(e) => pSize(s.key, { widthIn: +e.target.value })} />×
                    <input type="number" min={1} step={0.1} aria-label={`${s.label} height in inches`} className="input !py-1.5 w-[72px]" value={s.heightIn} onChange={(e) => pSize(s.key, { heightIn: +e.target.value })} />
                  </div></td>
                  <td className="px-4 py-2"><input type="number" min={0} step={0.01} aria-label={`${s.label} default price`} className="input !py-1.5 w-28" value={s.price} onChange={(e) => pSize(s.key, { price: +e.target.value })} /></td>
                  <td className="px-4 py-2"><div className="flex h-11 w-11 items-end justify-center" role="img" aria-label={`Preview of ${s.widthIn} by ${s.heightIn} inch frame`}><div className="border-2 border-ink bg-white" style={{ width: Math.min(44, s.widthIn * PREVIEW_PX_PER_IN), height: Math.min(44, s.heightIn * PREVIEW_PX_PER_IN) }} /></div></td>
                  <td className="px-4 py-2"><Toggle label={`${s.label} active`} checked={s.active} disabled={!canEdit} onChange={(v) => pSize(s.key, { active: v })} /></td>
                  <td className="px-4 py-2">{canEdit && <button aria-label={`Delete ${s.label}`} className="grid h-10 w-10 place-items-center rounded text-red-700 hover:bg-red-50" onClick={() => remove("size", s, s.label, setSizes)}><Trash2 size={15} /></button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </section>

        <div className="space-y-6">
          {/* COLOURS */}
          <section className="card p-5">
            <div className="flex items-center justify-between">
              <div><h2 className="font-semibold">Frame colours & materials</h2><p className="text-xs text-neutral-600">Extra charge added to the size price</p></div>
              {canEdit && <button className="abtn-light" onClick={() => setColours([...colours, { key: newKey(), id: null, name: "New colour", hex: "#888888", surcharge: 0, active: false }])}><Plus size={15} /> Add</button>}
            </div>
            <ul className="mt-4 space-y-2">
              {colours.map((c) => (
                <li key={c.key} className="flex flex-wrap items-center gap-3 rounded-lg border p-2.5">
                  <label className="relative h-11 w-11 shrink-0 cursor-pointer overflow-hidden rounded-full border" style={{ background: c.hex }}>
                    <input type="color" value={c.hex} onChange={(e) => pColour(c.key, { hex: e.target.value })} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" aria-label={`${c.name} colour`} />
                  </label>
                  <input aria-label="Colour name" className="input min-w-0 flex-1 basis-32 !py-1.5" value={c.name} onChange={(e) => pColour(c.key, { name: e.target.value })} />
                  <div className="ml-auto flex shrink-0 items-center gap-1 text-sm text-neutral-600">+Rs<input type="number" min={0} step={0.01} aria-label={`${c.name} extra charge in rupees`} className="input !py-1.5 w-20" value={c.surcharge} onChange={(e) => pColour(c.key, { surcharge: +e.target.value })} /></div>
                  <Toggle label={`${c.name} active`} checked={c.active} disabled={!canEdit} onChange={(v) => pColour(c.key, { active: v })} />
                  {canEdit && <button aria-label={`Delete ${c.name}`} className="grid h-10 w-10 place-items-center rounded text-red-700 hover:bg-red-50" onClick={() => remove("colour", c, c.name, setColours)}><Trash2 size={15} /></button>}
                </li>
              ))}
            </ul>
          </section>

          {/* EXTRAS */}
          <section className="card p-5">
            <div className="flex items-center justify-between">
              <div><h2 className="font-semibold">Checkout extras</h2><p className="text-xs text-neutral-600">Optional add-ons shown in checkout</p></div>
              {canEdit && <button className="abtn-light" onClick={() => setExtras([...extras, { key: newKey(), id: null, code: "", name: "New extra", description: "", price: 100, active: false }])}><Plus size={15} /> Add</button>}
            </div>
            <ul className="mt-4 space-y-2">
              {extras.map((a) => (
                <li key={a.key} className="rounded-lg border p-3">
                  <div className="flex items-center gap-3">
                    <input aria-label="Extra name" className="input min-w-0 !py-1.5 font-medium" value={a.name} onChange={(e) => pExtra(a.key, { name: e.target.value })} />
                    <input type="number" min={0} step={0.01} className="input !py-1.5 w-24" value={a.price} onChange={(e) => pExtra(a.key, { price: +e.target.value })} aria-label={`${a.name} price in rupees`} />
                    <Toggle label={`${a.name} active`} checked={a.active} disabled={!canEdit} onChange={(v) => pExtra(a.key, { active: v })} />
                    {canEdit && <button aria-label={`Delete ${a.name}`} className="grid h-10 w-10 shrink-0 place-items-center rounded text-red-700 hover:bg-red-50" onClick={() => remove("add_on", a, a.name, setExtras)}><Trash2 size={15} /></button>}
                  </div>
                  <input aria-label={`${a.name} description`} className="input mt-2 !py-1.5 text-xs" value={a.description} placeholder="Short description" onChange={(e) => pExtra(a.key, { description: e.target.value })} />
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-neutral-600">Free delivery threshold: {formatLkr(options.delivery.freeThresholdCents)} · Standard delivery {formatLkr(options.delivery.feeCents)}</p>
          </section>
        </div>
      </fieldset>
      <fieldset disabled={!canEdit || pending}>
        <FrameTypesSection rows={frameTypes} canEdit={canEdit}
          sizes={sizes.flatMap((s) => (s.id === null ? [] : [{ id: s.id, label: s.label, active: s.active }]))}
          onAdd={() => setFrameTypes([...frameTypes, { key: newKey(), id: null, name: "New frame type", description: "", prices: {}, active: false }])}
          onChange={pFrame} onRemove={(t) => remove("frame_type", t, t.name, setFrameTypes)} />
      </fieldset>
    </>
  );
}
