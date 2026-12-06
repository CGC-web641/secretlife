"use client";
import { useState } from "react";
import { CheckCircle2, Plus, Trash2 } from "lucide-react";
import { addOns as seedAddOns, DELIVERY_FEE, frameColours as seedColours, frameSizes as seedSizes, formatRs, FREE_DELIVERY, type AddOn, type FrameColour, type FrameSize } from "@/lib/data";

/** Size preview: one scale for width and height so the rectangle keeps the real proportions (largest size, 30 in, = 40 px). */
const PREVIEW_PX_PER_IN = 40 / 30;
import { PageHeader, Toggle } from "@/components/admin/ui";

export default function OptionsPage() {
  const [sizes, setSizes] = useState<FrameSize[]>(seedSizes);
  const [colours, setColours] = useState<FrameColour[]>(seedColours);
  const [extras, setExtras] = useState<AddOn[]>(seedAddOns);
  const patch = <T extends { id: string }>(set: React.Dispatch<React.SetStateAction<T[]>>) => (id: string, p: Partial<T>) => set((l) => l.map((x) => (x.id === id ? { ...x, ...p } : x)));
  const pSize = patch(setSizes), pColour = patch(setColours), pExtra = patch(setExtras);
  const [saved, setSaved] = useState(false);
  const save = () => { setSaved(true); setTimeout(() => setSaved(false), 2500); };

  return (
    <>
      <PageHeader title="Sizes & Frames" subtitle="Shared options used by every product: print sizes, frame colours and checkout extras."
        actions={<>{saved && <span role="status" className="flex items-center gap-1.5 text-sm text-sage-deep"><CheckCircle2 size={16} /> Saved</span>}<button className="abtn-dark" onClick={save}>Save changes</button></>} />

      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        {/* SIZES */}
        <section className="card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 p-5">
            <div><h2 className="font-semibold">Frame sizes</h2><p className="text-xs text-neutral-600">Default price per size. Each product can override it.</p></div>
            <button className="abtn-light" onClick={() => setSizes([...sizes, { id: `s${Date.now()}`, label: "New size", dims: "", widthIn: 10, heightIn: 12, basePrice: 0, active: false }])}><Plus size={15} /> Add size</button>
          </div>
          <div className="relative overflow-x-auto">
          <table className="w-full min-w-[620px] text-sm">
            <thead className="bg-neutral-50 text-left text-xs uppercase tracking-wider text-neutral-600"><tr><th className="px-4 py-2.5">Name</th><th className="px-4 py-2.5">W × H (in)</th><th className="px-4 py-2.5">Default price (Rs)</th><th className="px-4 py-2.5">Preview</th><th className="px-4 py-2.5">Active</th><th className="px-4 py-2.5"><span className="sr-only">Delete</span></th></tr></thead>
            <tbody className="divide-y">
              {sizes.map((s) => (
                <tr key={s.id}>
                  <td className="px-4 py-2"><input aria-label="Size name" className="input min-w-24 !py-1.5" value={s.label} onChange={(e) => pSize(s.id, { label: e.target.value })} /></td>
                  <td className="px-4 py-2"><div className="flex items-center gap-1">
                    <input type="number" min={1} step={0.1} aria-label={`${s.label} width in inches`} className="input !py-1.5 w-[72px]" value={s.widthIn} onChange={(e) => pSize(s.id, { widthIn: +e.target.value, dims: `${e.target.value} × ${s.heightIn} in` })} />×
                    <input type="number" min={1} step={0.1} aria-label={`${s.label} height in inches`} className="input !py-1.5 w-[72px]" value={s.heightIn} onChange={(e) => pSize(s.id, { heightIn: +e.target.value, dims: `${s.widthIn} × ${e.target.value} in` })} />
                  </div></td>
                  <td className="px-4 py-2"><input type="number" min={0} aria-label={`${s.label} default price`} className="input !py-1.5 w-28" value={s.basePrice} onChange={(e) => pSize(s.id, { basePrice: +e.target.value })} /></td>
                  <td className="px-4 py-2"><div className="flex h-11 w-11 items-end justify-center" role="img" aria-label={`Preview of ${s.widthIn} by ${s.heightIn} inch frame`}><div className="border-2 border-ink bg-white" style={{ width: Math.min(44, s.widthIn * PREVIEW_PX_PER_IN), height: Math.min(44, s.heightIn * PREVIEW_PX_PER_IN) }} /></div></td>
                  <td className="px-4 py-2"><Toggle label={`${s.label} active`} checked={s.active} onChange={(v) => pSize(s.id, { active: v })} /></td>
                  <td className="px-4 py-2"><button aria-label={`Delete ${s.label}`} className="grid h-10 w-10 place-items-center rounded text-red-700 hover:bg-red-50" onClick={() => setSizes(sizes.filter((x) => x.id !== s.id))}><Trash2 size={15} /></button></td>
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
              <button className="abtn-light" onClick={() => setColours([...colours, { id: `c${Date.now()}`, name: "New colour", hex: "#888888", surcharge: 0, active: false }])}><Plus size={15} /> Add</button>
            </div>
            <ul className="mt-4 space-y-2">
              {colours.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-3 rounded-lg border p-2.5">
                  <label className="relative h-11 w-11 shrink-0 cursor-pointer overflow-hidden rounded-full border" style={{ background: c.hex }}>
                    <input type="color" value={c.hex} onChange={(e) => pColour(c.id, { hex: e.target.value })} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" aria-label={`${c.name} colour`} />
                  </label>
                  <input aria-label="Colour name" className="input min-w-0 flex-1 basis-32 !py-1.5" value={c.name} onChange={(e) => pColour(c.id, { name: e.target.value })} />
                  <div className="ml-auto flex shrink-0 items-center gap-1 text-sm text-neutral-600">+Rs<input type="number" min={0} aria-label={`${c.name} extra charge in rupees`} className="input !py-1.5 w-20" value={c.surcharge} onChange={(e) => pColour(c.id, { surcharge: +e.target.value })} /></div>
                  <Toggle label={`${c.name} active`} checked={c.active} onChange={(v) => pColour(c.id, { active: v })} />
                </li>
              ))}
            </ul>
          </section>

          {/* EXTRAS */}
          <section className="card p-5">
            <div className="flex items-center justify-between">
              <div><h2 className="font-semibold">Checkout extras</h2><p className="text-xs text-neutral-600">Optional add-ons shown in checkout</p></div>
              <button className="abtn-light" onClick={() => setExtras([...extras, { id: `x${Date.now()}`, name: "New extra", description: "", price: 0, active: false }])}><Plus size={15} /> Add</button>
            </div>
            <ul className="mt-4 space-y-2">
              {extras.map((a) => (
                <li key={a.id} className="rounded-lg border p-3">
                  <div className="flex items-center gap-3">
                    <input aria-label="Extra name" className="input min-w-0 !py-1.5 font-medium" value={a.name} onChange={(e) => pExtra(a.id, { name: e.target.value })} />
                    <input type="number" min={0} className="input !py-1.5 w-24" value={a.price} onChange={(e) => pExtra(a.id, { price: +e.target.value })} aria-label={`${a.name} price in rupees`} />
                    <Toggle label={`${a.name} active`} checked={a.active} onChange={(v) => pExtra(a.id, { active: v })} />
                  </div>
                  <input aria-label={`${a.name} description`} className="input mt-2 !py-1.5 text-xs" value={a.description} placeholder="Short description" onChange={(e) => pExtra(a.id, { description: e.target.value })} />
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-neutral-600">Free delivery threshold: {formatRs(FREE_DELIVERY)} · Standard delivery {formatRs(DELIVERY_FEE)}</p>
          </section>
        </div>
      </div>
    </>
  );
}
