"use client";
import Image from "next/image";
import { useMemo, useState } from "react";
import { ImagePlus, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { ALL_SIZES, categories, formatRs, products as seed, sizeGuides, totalStock, type Product } from "@/lib/data";
import { Modal, PageHeader, Toggle } from "@/components/admin/ui";

const slugify = (s: string) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
const blank = (): Product => ({ id: "", slug: "", name: "", categoryId: "c1", price: 0, images: [], description: "", details: [], stock: {}, isNew: true, status: "draft", createdAt: new Date().toISOString().slice(0, 10) });

export default function ProductsPage() {
  const [list, setList] = useState<Product[]>(seed);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("all");
  const [tab, setTab] = useState<"all" | "active" | "draft" | "offers">("all");
  const [editing, setEditing] = useState<Product | null>(null);

  const filtered = useMemo(() => list.filter((p) =>
    (cat === "all" || p.categoryId === cat) &&
    p.name.toLowerCase().includes(q.toLowerCase()) &&
    (tab === "all" || (tab === "offers" ? !!p.compareAtPrice : p.status === tab))
  ), [list, q, cat, tab]);

  const save = () => {
    if (!editing) return;
    const p = { ...editing, slug: editing.slug || slugify(editing.name) };
    setList((l) => (p.id ? l.map((x) => (x.id === p.id ? p : x)) : [{ ...p, id: `p${Date.now()}` }, ...l]));
    setEditing(null);
  };

  const tabs = [
    { k: "all", l: "All", n: list.length }, { k: "active", l: "Active", n: list.filter((p) => p.status === "active").length },
    { k: "draft", l: "Draft", n: list.filter((p) => p.status === "draft").length }, { k: "offers", l: "On offer", n: list.filter((p) => p.compareAtPrice).length },
  ] as const;

  return (
    <>
      <PageHeader title="Clothing" subtitle="Add and manage products, stock per size, new arrivals and special offers."
        actions={<button className="abtn-dark" onClick={() => setEditing(blank())}><Plus size={16} /> Add product</button>} />

      <div className="card">
        <div className="flex flex-wrap items-center gap-3 border-b p-3">
          <div className="flex gap-1">
            {tabs.map((t) => (
              <button key={t.k} onClick={() => setTab(t.k)} className={`rounded-lg px-3 py-1.5 text-sm ${tab === t.k ? "bg-neutral-900 text-white" : "text-neutral-600 hover:bg-neutral-100"}`}>{t.l} <span className="opacity-60">{t.n}</span></button>
            ))}
          </div>
          <div className="ml-auto flex gap-2">
            <div className="relative"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" /><input className="input pl-9 w-56" placeholder="Search products" value={q} onChange={(e) => setQ(e.target.value)} /></div>
            <select className="input w-40" value={cat} onChange={(e) => setCat(e.target.value)}><option value="all">All categories</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-neutral-50 text-left text-xs uppercase tracking-wider text-neutral-500">
              <tr><th className="px-4 py-3">Product</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Category</th><th className="px-4 py-3">Stock by size</th><th className="px-4 py-3 text-right">Price</th><th className="px-4 py-3">Tags</th><th /></tr>
            </thead>
            <tbody className="divide-y">
              {filtered.map((p) => {
                const total = totalStock(p);
                return (
                  <tr key={p.id} className="hover:bg-neutral-50">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="relative h-14 w-11 shrink-0 overflow-hidden rounded bg-cream">{p.images[0] && <Image src={p.images[0]} alt="" fill sizes="44px" className="object-cover" />}</div>
                        <div><p className="font-medium">{p.name}</p><p className="text-xs text-neutral-500">{total} in stock</p></div>
                      </div>
                    </td>
                    <td className="px-4 py-3"><span className={`badge ${p.status === "active" ? "bg-sage-soft text-sage-deep" : "bg-neutral-100 text-neutral-600"}`}>{p.status === "active" ? "Active" : "Draft"}</span></td>
                    <td className="px-4 py-3 text-neutral-600">{categories.find((c) => c.id === p.categoryId)?.name}</td>
                    <td className="px-4 py-3">
                      <div className="flex gap-1">
                        {ALL_SIZES.map((s) => {
                          const n = p.stock[s] ?? 0;
                          return <span key={s} title={s} className={`grid h-7 w-9 place-items-center rounded text-[11px] tabular-nums ${n === 0 ? "bg-red-50 text-red-600" : n <= 2 ? "bg-amber-50 text-amber-700" : "bg-neutral-100 text-neutral-700"}`}>
                            <span className="leading-none">{s.split(" - ")[1]}<br /><b>{n}</b></span></span>;
                        })}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {p.compareAtPrice && <s className="block text-xs text-neutral-400">{formatRs(p.compareAtPrice)}</s>}
                      <span className={p.compareAtPrice ? "text-blush-deep font-medium" : ""}>{formatRs(p.price)}</span>
                    </td>
                    <td className="px-4 py-3"><div className="flex flex-wrap gap-1">
                      {p.isNew && <span className="badge bg-ink text-white">New arrival</span>}
                      {p.compareAtPrice && <span className="badge bg-blush-soft text-blush-deep">Special offer</span>}
                    </div></td>
                    <td className="px-4 py-3"><div className="flex justify-end gap-1">
                      <button className="rounded p-2 hover:bg-neutral-100" aria-label="Edit" onClick={() => setEditing({ ...p, stock: { ...p.stock }, images: [...p.images] })}><Pencil size={16} /></button>
                      <button className="rounded p-2 text-red-600 hover:bg-red-50" aria-label="Delete" onClick={() => confirm(`Delete ${p.name}?`) && setList((l) => l.filter((x) => x.id !== p.id))}><Trash2 size={16} /></button>
                    </div></td>
                  </tr>
                );
              })}
              {!filtered.length && <tr><td colSpan={7} className="px-4 py-12 text-center text-neutral-500">No products match your filters.</td></tr>}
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
  const cat = categories.find((c) => c.id === p.categoryId);
  const onOffer = p.compareAtPrice !== undefined;
  return (
    <div className="space-y-8">
      <Section title="Basic information">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="md:col-span-2"><label className="label">Product name</label><input className="input" value={p.name} onChange={(e) => set({ ...p, name: e.target.value, slug: p.id ? p.slug : slugify(e.target.value) })} placeholder="e.g. Laced Lace-Up Back Shirt" /></div>
          <div><label className="label">Category</label><select className="input" value={p.categoryId} onChange={(e) => set({ ...p, categoryId: e.target.value })}>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
          <div><label className="label">Status</label><select className="input" value={p.status} onChange={(e) => set({ ...p, status: e.target.value as Product["status"] })}><option value="active">Active (visible)</option><option value="draft">Draft (hidden)</option></select></div>
          <div className="md:col-span-2"><label className="label">Description</label><textarea rows={4} className="input" value={p.description} onChange={(e) => set({ ...p, description: e.target.value })} /></div>
          <div className="self-start"><label className="label">Model note</label><input className="input" value={p.modelNote ?? ""} onChange={(e) => set({ ...p, modelNote: e.target.value })} placeholder="Model is wearing UK 6" /></div>
          <div><label className="label">Details & care <span className="text-neutral-400">(one per line)</span></label><textarea rows={4} className="input" value={p.details.join("\n")} onChange={(e) => set({ ...p, details: e.target.value.split("\n") })} /></div>
        </div>
      </Section>

      <Section title="Images">
        <div className="flex flex-wrap gap-3">
          {p.images.map((src, i) => (
            <div key={src + i} className="group relative h-32 w-24 overflow-hidden rounded-lg bg-cream">
              <Image src={src} alt="" fill sizes="96px" className="object-cover" />
              {i === 0 && <span className="absolute left-1 top-1 badge bg-white text-[10px]">Main</span>}
              <button onClick={() => set({ ...p, images: p.images.filter((_, j) => j !== i) })} className="absolute right-1 top-1 hidden rounded-full bg-white p-1 group-hover:block" aria-label="Remove image"><X size={12} /></button>
            </div>
          ))}
          <button onClick={() => set({ ...p, images: [...p.images, `/placeholders/p${(p.images.length % 16) + 1}.svg`] })} className="grid h-32 w-24 place-items-center rounded-lg border-2 border-dashed border-neutral-300 text-neutral-500 hover:border-neutral-500">
            <span className="flex flex-col items-center gap-1 text-xs"><ImagePlus size={20} />Add</span>
          </button>
        </div>
        <p className="mt-2 text-xs text-neutral-500">Use 3:4 portrait photos (e.g. 1200 × 1600px). The second image shows on hover in the store.</p>
      </Section>

      <Section title="Pricing">
        <div className="grid gap-4 md:grid-cols-2">
          <div><label className="label">Price (Rs)</label><input type="number" className="input" value={p.price || ""} onChange={(e) => set({ ...p, price: +e.target.value })} /></div>
          <div className="flex items-end justify-between gap-3 rounded-lg border p-3">
            <div><p className="text-sm font-medium">Special offer</p><p className="text-xs text-neutral-500">Shows in “Special Offers” with a sale badge</p></div>
            <Toggle checked={onOffer} onChange={(v) => set({ ...p, compareAtPrice: v ? Math.round(p.price * 1.25) : undefined })} />
          </div>
          {onOffer && <div><label className="label">Original price — shown crossed out (Rs)</label><input type="number" className="input" value={p.compareAtPrice || ""} onChange={(e) => set({ ...p, compareAtPrice: +e.target.value })} />
            {p.compareAtPrice! > p.price && <p className="mt-1 text-xs text-blush-deep">{Math.round((1 - p.price / p.compareAtPrice!) * 100)}% off</p>}</div>}
        </div>
      </Section>

      <Section title="Stock by size" aside={<span className="text-xs text-neutral-500">Size guide: <b>{sizeGuides.find((g) => g.id === cat?.sizeGuideId)?.name}</b></span>}>
        <div className="grid grid-cols-3 gap-3 md:grid-cols-6">
          {ALL_SIZES.map((s) => (
            <div key={s}><label className="label">{s}</label><input type="number" min={0} className="input text-center" value={p.stock[s] ?? 0} onChange={(e) => set({ ...p, stock: { ...p.stock, [s]: +e.target.value } })} /></div>
          ))}
        </div>
      </Section>

      <Section title="Visibility">
        <div className="flex items-center justify-between rounded-lg border p-3"><div><p className="text-sm font-medium">New arrival</p><p className="text-xs text-neutral-500">Show in the “New Arrivals” section on the home page</p></div><Toggle checked={p.isNew} onChange={(v) => set({ ...p, isNew: v })} /></div>
      </Section>

      <Section title="Search engine listing">
        <div className="rounded-lg border p-4">
          <p className="text-xs text-neutral-500">secretlife.lk › products › {p.slug || slugify(p.name) || "product-handle"}</p>
          <p className="mt-1 text-[17px] text-[#1a0dab]">{p.name || "Product name"} | Secret Life</p>
          <p className="mt-1 line-clamp-2 text-sm text-neutral-600">{p.description || "Product description will appear here in Google results."}</p>
        </div>
        <div className="mt-3"><label className="label">URL handle</label><input className="input" value={p.slug} onChange={(e) => set({ ...p, slug: slugify(e.target.value) })} /></div>
      </Section>
    </div>
  );
}

function Section({ title, children, aside }: { title: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return <section><div className="mb-3 flex items-center justify-between"><h3 className="text-sm font-semibold">{title}</h3>{aside}</div>{children}</section>;
}
