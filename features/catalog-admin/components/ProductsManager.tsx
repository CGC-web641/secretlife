"use client";
import Image from "next/image";
import { useMemo, useState } from "react";
import { ImagePlus, Images, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { categories, frameColours, frameSizes, fromPrice, products as seed, TEXT_FIELD_LABELS, type Product, type TextField } from "@/features/catalog";
import { formatRs } from "@/lib/format";
import { Modal, PageHeader, Toggle } from "@/components/ui/admin";

const slugify = (s: string) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
const blank = (): Product => ({ id: "", slug: "", name: "", kind: "personalised", categoryIds: [], images: [], description: "", included: [], sizePrices: [], colourIds: ["black", "white"], photoSlots: 1, textFields: [], isNew: true, status: "draft", createdAt: new Date().toISOString().slice(0, 10) });

export function ProductsManager() {
  const [list, setList] = useState<Product[]>(seed);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("all");
  const [tab, setTab] = useState<"all" | "personalised" | "wall-art" | "draft" | "offers">("all");
  const [editing, setEditing] = useState<Product | null>(null);

  const filtered = useMemo(() => list.filter((p) =>
    (cat === "all" || p.categoryIds.includes(cat)) &&
    p.name.toLowerCase().includes(q.toLowerCase()) &&
    (tab === "all" || (tab === "offers" ? !!p.discountPct : tab === "draft" ? p.status === "draft" : p.kind === tab))
  ), [list, q, cat, tab]);

  const save = () => {
    if (!editing) return;
    const p = { ...editing, slug: editing.slug || slugify(editing.name) };
    setList((l) => (p.id ? l.map((x) => (x.id === p.id ? p : x)) : [{ ...p, id: `p${Date.now()}` }, ...l]));
    setEditing(null);
  };

  const tabs = [
    { k: "all", l: "All", n: list.length },
    { k: "personalised", l: "Personalised", n: list.filter((p) => p.kind === "personalised").length },
    { k: "wall-art", l: "Wall art", n: list.filter((p) => p.kind === "wall-art").length },
    { k: "offers", l: "On offer", n: list.filter((p) => p.discountPct).length },
    { k: "draft", l: "Draft", n: list.filter((p) => p.status === "draft").length },
  ] as const;

  return (
    <>
      <PageHeader title="Frames & Wall Art" subtitle="Personalised frame templates (customers upload photos) and ready-made wall art."
        actions={<button className="abtn-dark" onClick={() => setEditing(blank())}><Plus size={16} /> Add product</button>} />

      <div className="card">
        <div className="flex flex-wrap items-center gap-3 border-b p-3">
          <div className="flex flex-wrap gap-1" role="group" aria-label="Product type">
            {tabs.map((t) => (
              <button key={t.k} onClick={() => setTab(t.k)} aria-pressed={tab === t.k} className={`min-h-10 rounded-lg px-3 py-1.5 text-sm ${tab === t.k ? "bg-neutral-900 text-white" : "text-neutral-700 hover:bg-neutral-100"}`}>{t.l} <span className="opacity-70">{t.n}</span></button>
            ))}
          </div>
          <div className="flex w-full flex-wrap gap-2 sm:ml-auto sm:w-auto sm:flex-nowrap">
            <div className="relative w-full sm:w-56"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500" aria-hidden /><input type="search" aria-label="Search products" className="input pl-9" placeholder="Search products" value={q} onChange={(e) => setQ(e.target.value)} /></div>
            <select aria-label="Filter by occasion" className="input w-full sm:w-44" value={cat} onChange={(e) => setCat(e.target.value)}><option value="all">All occasions</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          </div>
        </div>
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[860px] text-sm">
            <thead className="bg-neutral-50 text-left text-xs uppercase tracking-wider text-neutral-600">
              <tr><th className="px-4 py-3">Product</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">Occasions</th><th className="px-4 py-3">Sizes</th><th className="px-4 py-3">Frame colours</th><th className="px-4 py-3 text-right">From</th><th className="px-4 py-3">Status</th><th className="px-4 py-3"><span className="sr-only">Actions</span></th></tr>
            </thead>
            <tbody className="divide-y">
              {filtered.map((p) => (
                <tr key={p.id} className="hover:bg-neutral-50">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <div className="relative h-14 w-11 shrink-0 overflow-hidden rounded bg-cream">{p.images[0] && <Image src={p.images[0]} alt="" fill sizes="44px" className="object-cover" />}</div>
                      <div>
                        <p className="font-medium">{p.name}</p>
                        <div className="mt-0.5 flex gap-1">
                          {p.isNew && <span className="badge bg-ink text-white">New</span>}
                          {p.discountPct && <span className="badge bg-blush-soft text-blush-deep">-{p.discountPct}%</span>}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    {p.kind === "personalised"
                      ? <span className="inline-flex items-center gap-1 whitespace-nowrap text-neutral-700"><Images size={14} /> {p.photoSlots} photo{p.photoSlots > 1 ? "s" : ""}</span>
                      : <span className="text-neutral-600">Wall art</span>}
                  </td>
                  <td className="max-w-[180px] px-4 py-3 text-neutral-600">{p.categoryIds.map((id) => categories.find((c) => c.id === id)?.name).join(", ")}</td>
                  <td className="px-4 py-3"><div className="flex flex-wrap gap-1">{p.sizePrices.map((s) => <span key={s.sizeId} className="badge bg-neutral-100 text-neutral-700">{frameSizes.find((f) => f.id === s.sizeId)?.label}</span>)}</div></td>
                  <td className="px-4 py-3"><div className="flex -space-x-1">{p.colourIds.map((id) => { const c = frameColours.find((x) => x.id === id)!; return <span key={id} title={c.name} role="img" aria-label={c.name} className="h-5 w-5 rounded-full border-2 border-white ring-1 ring-neutral-300" style={{ background: c.hex }} />; })}</div></td>
                  <td className="px-4 py-3 text-right tabular-nums">{p.sizePrices.length ? formatRs(fromPrice(p)) : "—"}</td>
                  <td className="px-4 py-3"><span className={`badge ${p.status === "active" ? "bg-sage-soft text-sage-deep" : "bg-neutral-100 text-neutral-600"}`}>{p.status === "active" ? "Active" : "Draft"}</span></td>
                  <td className="px-4 py-3"><div className="flex justify-end gap-1">
                    <button className="grid h-10 w-10 place-items-center rounded hover:bg-neutral-100" aria-label={`Edit ${p.name}`} onClick={() => setEditing(structuredClone(p))}><Pencil size={16} /></button>
                    <button className="grid h-10 w-10 place-items-center rounded text-red-700 hover:bg-red-50" aria-label={`Delete ${p.name}`} onClick={() => confirm(`Delete ${p.name}?`) && setList((l) => l.filter((x) => x.id !== p.id))}><Trash2 size={16} /></button>
                  </div></td>
                </tr>
              ))}
              {!filtered.length && <tr><td colSpan={8} className="px-4 py-12 text-center text-neutral-600">No products match your filters.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <Modal wide open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? "Edit product" : "Add product"}
        footer={<><button className="abtn-light" onClick={() => setEditing(null)}>Cancel</button><button className="abtn-dark" onClick={save} disabled={!editing?.name}>Save product</button></>}>
        {editing && <ProductForm p={editing} set={setEditing} />}
      </Modal>
    </>
  );
}

function ProductForm({ p, set }: { p: Product; set: (p: Product) => void }) {
  const personalised = p.kind === "personalised";
  const toggleIn = <T,>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  return (
    <div className="space-y-8">
      <Section title="Product type">
        <div className="grid gap-3 md:grid-cols-2">
          {([["personalised", "Personalised frame", "Customer uploads photos; you design, print and frame."], ["wall-art", "Wall art", "Ready-made print. No photos needed."]] as const).map(([k, t, d]) => (
            <button type="button" key={k} onClick={() => set({ ...p, kind: k, photoSlots: k === "wall-art" ? 0 : Math.max(1, p.photoSlots), textFields: k === "wall-art" ? [] : p.textFields })}
              aria-pressed={p.kind === k} className={`rounded-lg border p-4 text-left ${p.kind === k ? "border-ink ring-2 ring-ink/10" : "border-neutral-200"}`}>
              <p className="text-sm font-medium">{t}</p><p className="mt-1 text-xs text-neutral-600">{d}</p>
            </button>
          ))}
        </div>
      </Section>

      <Section title="Basic information">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="md:col-span-2"><label htmlFor="pf-name" className="label">Product name</label><input id="pf-name" className="input" value={p.name} onChange={(e) => set({ ...p, name: e.target.value, slug: p.id ? p.slug : slugify(e.target.value) })} placeholder="e.g. Birthday Memory Frame" /></div>
          <div className="md:col-span-2"><label htmlFor="pf-desc" className="label">Description</label><textarea id="pf-desc" rows={3} className="input" value={p.description} onChange={(e) => set({ ...p, description: e.target.value })} /></div>
          <div><label htmlFor="pf-included" className="label">What&apos;s included <span className="font-normal text-neutral-600">(one per line)</span></label><textarea id="pf-included" rows={4} className="input" value={p.included.join("\n")} onChange={(e) => set({ ...p, included: e.target.value.split("\n") })} /></div>
          <div className="space-y-3">
            <div><label htmlFor="pf-status" className="label">Status</label><select id="pf-status" className="input" value={p.status} onChange={(e) => set({ ...p, status: e.target.value as Product["status"] })}><option value="active">Active (visible)</option><option value="draft">Draft (hidden)</option></select></div>
            <div className="flex items-center justify-between gap-3 rounded-lg border p-3"><div><p className="text-sm font-medium">New arrival</p><p className="text-xs text-neutral-600">Show on the home page</p></div><Toggle label="New arrival" checked={p.isNew} onChange={(v) => set({ ...p, isNew: v })} /></div>
          </div>
          <div className="md:col-span-2"><p id="pf-occasions" className="label">Occasions / collections</p>
            <div className="flex flex-wrap gap-2" role="group" aria-labelledby="pf-occasions">{categories.map((c) => (
              <button type="button" key={c.id} aria-pressed={p.categoryIds.includes(c.id)} onClick={() => set({ ...p, categoryIds: toggleIn(p.categoryIds, c.id) })} className={`rounded-full border px-3 py-2 text-xs ${p.categoryIds.includes(c.id) ? "border-ink bg-ink text-white" : "border-neutral-300"}`}>{c.name}</button>
            ))}</div>
          </div>
        </div>
      </Section>

      {personalised && (
        <Section title="Customer personalisation">
          <div className="grid gap-4 md:grid-cols-[180px_1fr]">
            <div><label htmlFor="pf-photos" className="label">Photos required</label><input id="pf-photos" type="number" min={1} max={12} className="input" value={p.photoSlots} onChange={(e) => set({ ...p, photoSlots: Math.min(12, Math.max(1, Math.round(+e.target.value) || 1)) })} />
              <p className="mt-1 text-xs text-neutral-600">Upload boxes shown to the customer</p></div>
            <div><p className="label">Text fields the customer fills in</p>
              <div className="grid gap-2 sm:grid-cols-2">{(Object.keys(TEXT_FIELD_LABELS) as TextField[]).map((f) => (
                <label key={f} className="flex items-center gap-2 rounded-lg border px-3 py-2.5 text-sm"><input className="h-4 w-4 accent-ink" type="checkbox" checked={p.textFields.includes(f)} onChange={() => set({ ...p, textFields: toggleIn(p.textFields, f) })} />{TEXT_FIELD_LABELS[f]}</label>
              ))}</div>
            </div>
          </div>
        </Section>
      )}

      <Section title={personalised ? "Sample / template images" : "Images"}>
        <div className="flex flex-wrap gap-3">
          {p.images.map((src, i) => (
            <div key={src + i} className="group relative h-32 w-[104px] overflow-hidden rounded-lg bg-cream">
              <Image src={src} alt="" fill sizes="104px" className="object-cover" />
              {i === 0 && <span className="badge absolute left-1 top-1 bg-white text-[10px]">Main</span>}
              <button onClick={() => set({ ...p, images: p.images.filter((_, j) => j !== i) })} className="absolute right-1 top-1 grid h-8 w-8 place-items-center rounded-full bg-white shadow" aria-label={`Remove image ${i + 1}`}><X size={14} /></button>
            </div>
          ))}
          <button onClick={() => set({ ...p, images: [...p.images, "/placeholders/f-family-white.svg"] })} aria-label="Add image" className="grid h-32 w-[104px] place-items-center rounded-lg border-2 border-dashed border-neutral-400 text-neutral-600 hover:border-neutral-600">
            <span className="flex flex-col items-center gap-1 text-xs"><ImagePlus size={20} />Add</span>
          </button>
        </div>
        <p className="mt-2 text-xs text-neutral-600">Use 4:5 mockups of the frame on a wall. The second image shows on hover in the store.</p>
      </Section>

      <Section title="Sizes & prices">
        <div className="relative overflow-x-auto rounded-lg border">
          <table className="w-full min-w-[520px] text-sm">
            <thead className="bg-neutral-50 text-left text-xs text-neutral-600"><tr><th className="w-10 px-3 py-2"><span className="sr-only">Offered</span></th><th className="px-3 py-2">Size</th><th className="px-3 py-2">Dimensions</th><th className="px-3 py-2">Default price</th><th className="px-3 py-2">Selling price (Rs)</th></tr></thead>
            <tbody className="divide-y">
              {frameSizes.filter((s) => s.active).map((s) => {
                const row = p.sizePrices.find((x) => x.sizeId === s.id);
                return (
                  <tr key={s.id} className={row ? "" : "text-neutral-500"}>
                    <td className="px-3 py-2"><input type="checkbox" className="h-4 w-4 accent-ink" aria-label={`Offer ${s.label}`} checked={!!row} onChange={() => set({ ...p, sizePrices: row ? p.sizePrices.filter((x) => x.sizeId !== s.id) : [...p.sizePrices, { sizeId: s.id, price: s.basePrice }] })} /></td>
                    <td className="px-3 py-2 font-medium">{s.label}</td><td className="px-3 py-2">{s.dims}</td><td className="px-3 py-2 tabular-nums">{formatRs(s.basePrice)}</td>
                    <td className="px-3 py-2"><input type="number" min={0} aria-label={`${s.label} selling price`} disabled={!row} className="input !py-1.5 w-32" value={row?.price ?? ""} onChange={(e) => set({ ...p, sizePrices: p.sizePrices.map((x) => (x.sizeId === s.id ? { ...x, price: +e.target.value } : x)) })} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="Frame colours offered">
        <div className="flex flex-wrap gap-2">{frameColours.filter((c) => c.active).map((c) => {
          const on = p.colourIds.includes(c.id);
          return (
            <button type="button" key={c.id} onClick={() => set({ ...p, colourIds: toggleIn(p.colourIds, c.id) })} aria-pressed={on} className={`flex items-center gap-2 rounded-full border px-3 py-2 text-sm ${on ? "border-ink" : "border-neutral-300 text-neutral-500"}`}>
              <span className="h-4 w-4 rounded-full border" style={{ background: c.hex }} aria-hidden />{c.name}{c.surcharge > 0 && <span className="text-xs text-neutral-600">+{formatRs(c.surcharge)}</span>}
            </button>
          );
        })}</div>
      </Section>

      <Section title="Special offer">
        <div className="flex flex-wrap items-center gap-4 rounded-lg border p-3">
          <Toggle label="Show in Special Offers" checked={!!p.discountPct} onChange={(v) => set({ ...p, discountPct: v ? 15 : undefined })} />
          <div className="flex-1"><p className="text-sm font-medium">Show in “Special Offers”</p><p className="text-xs text-neutral-600">Discount applies to every size</p></div>
          {!!p.discountPct && <div className="flex items-center gap-2"><input type="number" min={1} max={90} aria-label="Discount percentage" className="input !py-1.5 w-20" value={p.discountPct} onChange={(e) => set({ ...p, discountPct: Math.min(90, Math.max(1, Math.round(+e.target.value) || 1)) })} /><span className="text-sm">% off</span></div>}
        </div>
      </Section>

      <Section title="Search engine listing">
        <div className="rounded-lg border p-4">
          <p className="break-all text-xs text-neutral-600">secretlife.lk › products › {p.slug || slugify(p.name) || "product-handle"}</p>
          {/* Same title format as the product page's generateMetadata. */}
          <p className="mt-1 text-[17px] text-[#1a0dab]">{p.name || "Product name"} — {personalised ? "Custom Photo Frame Sri Lanka" : "Framed Print"} | Secret Life</p>
          <p className="mt-1 line-clamp-2 text-sm text-neutral-700">{p.description || "Product description will appear here in Google results."}</p>
        </div>
        <div className="mt-3"><label htmlFor="pf-slug" className="label">URL handle</label><input id="pf-slug" className="input" value={p.slug} onChange={(e) => set({ ...p, slug: slugify(e.target.value) })} /></div>
      </Section>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section><h3 className="mb-3 text-sm font-semibold">{title}</h3>{children}</section>;
}
