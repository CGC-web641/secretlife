"use client";
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { addOns as seedAddOns, frameColours as seedColours, frameSizes as seedSizes, formatRs, type AddOn, type FrameColour, type FrameSize } from "@/lib/data";
import { PageHeader, Toggle } from "@/components/admin/ui";

export default function OptionsPage() {
  const [sizes, setSizes] = useState<FrameSize[]>(seedSizes);
  const [colours, setColours] = useState<FrameColour[]>(seedColours);
  const [extras, setExtras] = useState<AddOn[]>(seedAddOns);
  const patch = <T extends { id: string }>(set: React.Dispatch<React.SetStateAction<T[]>>) => (id: string, p: Partial<T>) => set((l) => l.map((x) => (x.id === id ? { ...x, ...p } : x)));
  const pSize = patch(setSizes), pColour = patch(setColours), pExtra = patch(setExtras);

  return (
    <>
      <PageHeader title="Sizes & Frames" subtitle="Shared options used by every product: print sizes, frame colours and checkout extras."
        actions={<button className="abtn-dark">Save changes</button>} />

      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        {/* SIZES */}
        <section className="card overflow-hidden">
          <div className="flex items-center justify-between p-5">
            <div><h2 className="font-semibold">Frame sizes</h2><p className="text-xs text-neutral-500">Default price per size. Each product can override it.</p></div>
            <button className="abtn-light" onClick={() => setSizes([...sizes, { id: `s${Date.now()}`, label: "New size", dims: "", widthIn: 10, heightIn: 12, basePrice: 0, active: false }])}><Plus size={15} /> Add size</button>
          </div>
          <table className="w-full text-sm">
            <thead className="bg-neutral-50 text-left text-xs uppercase tracking-wider text-neutral-500"><tr><th className="px-4 py-2.5">Name</th><th className="px-4 py-2.5">W × H (in)</th><th className="px-4 py-2.5">Default price (Rs)</th><th className="px-4 py-2.5">Preview</th><th className="px-4 py-2.5">Active</th><th /></tr></thead>
            <tbody className="divide-y">
              {sizes.map((s) => (
                <tr key={s.id}>
                  <td className="px-4 py-2"><input className="input !py-1.5" value={s.label} onChange={(e) => pSize(s.id, { label: e.target.value })} /></td>
                  <td className="px-4 py-2"><div className="flex items-center gap-1">
                    <input type="number" className="input !py-1.5 w-16" value={s.widthIn} onChange={(e) => pSize(s.id, { widthIn: +e.target.value, dims: `${e.target.value} × ${s.heightIn} in` })} />×
                    <input type="number" className="input !py-1.5 w-16" value={s.heightIn} onChange={(e) => pSize(s.id, { heightIn: +e.target.value, dims: `${s.widthIn} × ${e.target.value} in` })} />
                  </div></td>
                  <td className="px-4 py-2"><input type="number" className="input !py-1.5 w-28" value={s.basePrice} onChange={(e) => pSize(s.id, { basePrice: +e.target.value })} /></td>
                  <td className="px-4 py-2"><div className="flex h-10 w-12 items-end"><div className="border-2 border-ink bg-white" style={{ width: s.widthIn * 1.5, height: s.heightIn * 1.3 }} /></div></td>
                  <td className="px-4 py-2"><Toggle checked={s.active} onChange={(v) => pSize(s.id, { active: v })} /></td>
                  <td className="px-4 py-2"><button aria-label="Delete size" className="rounded p-1.5 text-red-600 hover:bg-red-50" onClick={() => setSizes(sizes.filter((x) => x.id !== s.id))}><Trash2 size={15} /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <div className="space-y-6">
          {/* COLOURS */}
          <section className="card p-5">
            <div className="flex items-center justify-between">
              <div><h2 className="font-semibold">Frame colours & materials</h2><p className="text-xs text-neutral-500">Extra charge added to the size price</p></div>
              <button className="abtn-light" onClick={() => setColours([...colours, { id: `c${Date.now()}`, name: "New colour", hex: "#888888", surcharge: 0, active: false }])}><Plus size={15} /> Add</button>
            </div>
            <ul className="mt-4 space-y-2">
              {colours.map((c) => (
                <li key={c.id} className="flex items-center gap-3 rounded-lg border p-2.5">
                  <label className="relative h-9 w-9 shrink-0 cursor-pointer overflow-hidden rounded-full border" style={{ background: c.hex }}>
                    <input type="color" value={c.hex} onChange={(e) => pColour(c.id, { hex: e.target.value })} className="absolute inset-0 cursor-pointer opacity-0" aria-label={`${c.name} colour`} />
                  </label>
                  <input className="input !py-1.5" value={c.name} onChange={(e) => pColour(c.id, { name: e.target.value })} />
                  <div className="flex items-center gap-1 text-sm text-neutral-500">+<input type="number" className="input !py-1.5 w-20" value={c.surcharge} onChange={(e) => pColour(c.id, { surcharge: +e.target.value })} /></div>
                  <Toggle checked={c.active} onChange={(v) => pColour(c.id, { active: v })} />
                </li>
              ))}
            </ul>
          </section>

          {/* EXTRAS */}
          <section className="card p-5">
            <div className="flex items-center justify-between">
              <div><h2 className="font-semibold">Checkout extras</h2><p className="text-xs text-neutral-500">Optional add-ons shown in checkout</p></div>
              <button className="abtn-light" onClick={() => setExtras([...extras, { id: `x${Date.now()}`, name: "New extra", description: "", price: 0, active: false }])}><Plus size={15} /> Add</button>
            </div>
            <ul className="mt-4 space-y-2">
              {extras.map((a) => (
                <li key={a.id} className="rounded-lg border p-3">
                  <div className="flex items-center gap-3">
                    <input className="input !py-1.5 font-medium" value={a.name} onChange={(e) => pExtra(a.id, { name: e.target.value })} />
                    <input type="number" className="input !py-1.5 w-24" value={a.price} onChange={(e) => pExtra(a.id, { price: +e.target.value })} aria-label="Price" />
                    <Toggle checked={a.active} onChange={(v) => pExtra(a.id, { active: v })} />
                  </div>
                  <input className="input mt-2 !py-1.5 text-xs" value={a.description} placeholder="Short description" onChange={(e) => pExtra(a.id, { description: e.target.value })} />
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-neutral-500">Free delivery threshold: {formatRs(12000)} · Standard delivery {formatRs(400)}</p>
          </section>
        </div>
      </div>
    </>
  );
}
