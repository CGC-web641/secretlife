"use client";
import { useState } from "react";
import { Plus, Trash2, Eye } from "lucide-react";
import { categories, sizeGuides as seed, type SizeGuide } from "@/lib/data";
import { PageHeader } from "@/components/admin/ui";

export default function SizeGuidesPage() {
  const [guides, setGuides] = useState<SizeGuide[]>(seed);
  const [activeId, setActiveId] = useState(seed[0].id);
  const [unit, setUnit] = useState<"in" | "cm">("in");
  const g = guides.find((x) => x.id === activeId)!;
  const update = (next: SizeGuide) => setGuides((l) => l.map((x) => (x.id === next.id ? next : x)));
  const conv = (v: string) => (unit === "cm" && v ? (parseFloat(v) * 2.54).toFixed(1) : v);

  const addGuide = () => {
    const id = `sg${Date.now()}`;
    setGuides((l) => [...l, { id, name: "New size guide", unit: "in", columns: ["Bust", "Waist", "Hip"], rows: seed[0].rows.map((r) => ({ size: r.size, values: ["", "", ""] })) }]);
    setActiveId(id);
  };

  return (
    <>
      <PageHeader title="Size Guides" subtitle="Create size charts and assign them to categories. Customers see them on every product page."
        actions={<button className="abtn-dark" onClick={addGuide}><Plus size={16} /> New size guide</button>} />

      <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
        <aside className="card h-fit p-2">
          {guides.map((x) => (
            <button key={x.id} onClick={() => setActiveId(x.id)} className={`block w-full rounded-lg px-3 py-2.5 text-left text-sm ${x.id === activeId ? "bg-neutral-900 text-white" : "hover:bg-neutral-100"}`}>
              {x.name}
              <span className={`block text-xs ${x.id === activeId ? "text-white/60" : "text-neutral-500"}`}>{categories.filter((c) => c.sizeGuideId === x.id).map((c) => c.name).join(", ") || "Not assigned"}</span>
            </button>
          ))}
        </aside>

        <div className="space-y-6">
          <section className="card p-5">
            <div className="grid gap-4 md:grid-cols-2">
              <div><label className="label">Guide name</label><input className="input" value={g.name} onChange={(e) => update({ ...g, name: e.target.value })} /></div>
              <div><label className="label">Used by categories</label>
                <div className="flex flex-wrap gap-2 pt-1">{categories.map((c) => (
                  <span key={c.id} className={`badge ${c.sizeGuideId === g.id ? "bg-ink text-white" : "bg-neutral-100 text-neutral-500"}`}>{c.name}</span>
                ))}</div>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-between">
              <h2 className="text-sm font-semibold">Measurements</h2>
              <div className="flex items-center gap-2">
                <div className="flex rounded-lg border p-0.5 text-xs">{(["in", "cm"] as const).map((u) => <button key={u} onClick={() => setUnit(u)} className={`rounded-md px-3 py-1 ${unit === u ? "bg-ink text-white" : ""}`}>{u === "in" ? "Inches" : "Centimetres"}</button>)}</div>
                <button className="abtn-light !py-1.5 text-xs" onClick={() => update({ ...g, columns: [...g.columns, "New"], rows: g.rows.map((r) => ({ ...r, values: [...r.values, ""] })) })}><Plus size={14} /> Column</button>
              </div>
            </div>

            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-neutral-500">
                    <th className="py-2 pr-2 font-medium">Size</th>
                    {g.columns.map((c, ci) => (
                      <th key={ci} className="py-2 pr-2">
                        <div className="flex items-center gap-1">
                          <input className="input !py-1.5 font-medium" value={c} onChange={(e) => update({ ...g, columns: g.columns.map((x, j) => (j === ci ? e.target.value : x)) })} />
                          <button aria-label="Remove column" className="text-neutral-400 hover:text-red-600" onClick={() => update({ ...g, columns: g.columns.filter((_, j) => j !== ci), rows: g.rows.map((r) => ({ ...r, values: r.values.filter((_, j) => j !== ci) })) })}><Trash2 size={14} /></button>
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {g.rows.map((r, ri) => (
                    <tr key={r.size}>
                      <td className="py-1.5 pr-2 whitespace-nowrap font-medium">{r.size}</td>
                      {r.values.map((v, vi) => (
                        <td key={vi} className="py-1.5 pr-2">
                          <input className="input !py-1.5 text-center tabular-nums" value={conv(v)} readOnly={unit === "cm"}
                            onChange={(e) => update({ ...g, rows: g.rows.map((row, j) => (j === ri ? { ...row, values: row.values.map((x, k) => (k === vi ? e.target.value : x)) } : row)) })} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              {unit === "cm" && <p className="mt-2 text-xs text-neutral-500">Centimetres are converted automatically. Switch to inches to edit.</p>}
            </div>

            <div className="mt-5"><label className="label">Fit note shown to customers</label><textarea rows={2} className="input" value={g.note ?? ""} onChange={(e) => update({ ...g, note: e.target.value })} placeholder="e.g. If you are between sizes, choose the larger size." /></div>
            <div className="mt-5 flex justify-end"><button className="abtn-dark">Save changes</button></div>
          </section>

          <section className="card p-5">
            <h2 className="flex items-center gap-2 text-sm font-semibold"><Eye size={16} /> Customer preview</h2>
            <div className="mt-4 border bg-white p-6">
              <p className="text-sm uppercase tracking-[0.18em]">Size guide · {g.name}</p>
              <table className="mt-4 w-full text-sm">
                <thead><tr className="border-b text-left text-[11px] uppercase tracking-[0.15em] text-neutral-500"><th className="py-2">Size</th>{g.columns.map((c, i) => <th key={i} className="py-2">{c} ({unit})</th>)}</tr></thead>
                <tbody>{g.rows.map((r) => <tr key={r.size} className="border-b last:border-0"><td className="py-2 font-medium">{r.size}</td>{r.values.map((v, i) => <td key={i} className="py-2">{conv(v) || "—"}</td>)}</tr>)}</tbody>
              </table>
              {g.note && <p className="mt-4 text-xs text-neutral-500">{g.note}</p>}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
