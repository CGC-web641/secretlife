"use client";
import Image from "next/image";
import { useState } from "react";
import { ArrowDown, ArrowUp, ImagePlus, Pencil, Plus, Trash2 } from "lucide-react";
import { categories as seed, products, type Category } from "@/features/catalog";
import { Modal, PageHeader, Toggle } from "@/components/ui/admin";

const empty: Category = { id: "", name: "", slug: "", type: "occasion", description: "", image: "/placeholders/f-family-white.svg", visible: true, featured: false };
const slugify = (s: string) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

export function CategoriesManager() {
  const [list, setList] = useState<Category[]>(seed);
  const [editing, setEditing] = useState<Category | null>(null);
  const patch = (id: string, p: Partial<Category>) => setList((l) => l.map((c) => (c.id === id ? { ...c, ...p } : c)));
  const moveRow = (i: number, d: -1 | 1) => setList((l) => {
    const j = i + d;
    if (j < 0 || j >= l.length) return l;
    const next = [...l];
    const a = next[i], b = next[j];
    if (!a || !b) return l;
    next[i] = b;
    next[j] = a;
    return next;
  });

  const save = () => {
    if (!editing) return;
    if (editing.id) setList((l) => l.map((c) => (c.id === editing.id ? editing : c)));
    else setList((l) => [...l, { ...editing, id: `c${Date.now()}` }]);
    setEditing(null);
  };

  return (
    <>
      <PageHeader title="Occasions & Collections" subtitle="Group your frames by occasion and choose which appear in “Shop by Occasion” on the home page."
        actions={<button className="abtn-dark" onClick={() => setEditing({ ...empty })}><Plus size={16} /> Add occasion</button>} />

      <div className="card relative overflow-x-auto">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="bg-neutral-50 text-left text-xs uppercase tracking-wider text-neutral-600">
            <tr><th className="w-20 px-2 py-3"><span className="sr-only">Order</span></th><th className="px-4 py-3">Category</th><th className="px-4 py-3">Products</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">Visible in store</th><th className="px-4 py-3">On home page</th><th className="px-4 py-3"><span className="sr-only">Actions</span></th></tr>
          </thead>
          <tbody className="divide-y">
            {list.map((c, i) => (
              <tr key={c.id} className="hover:bg-neutral-50">
                <td className="px-2">
                  <div className="flex">
                    <button className="grid h-10 w-10 place-items-center rounded text-neutral-600 hover:bg-neutral-100 disabled:opacity-30" disabled={i === 0} onClick={() => moveRow(i, -1)} aria-label={`Move ${c.name} up`}><ArrowUp size={15} /></button>
                    <button className="grid h-10 w-10 place-items-center rounded text-neutral-600 hover:bg-neutral-100 disabled:opacity-30" disabled={i === list.length - 1} onClick={() => moveRow(i, 1)} aria-label={`Move ${c.name} down`}><ArrowDown size={15} /></button>
                  </div>
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <div className="relative h-12 w-10 overflow-hidden rounded bg-cream"><Image src={c.image} alt="" fill sizes="40px" className="object-cover" /></div>
                    <div><p className="font-medium">{c.name}</p><p className="text-xs text-neutral-600">/collections/{c.slug}</p></div>
                  </div>
                </td>
                <td className="px-4 py-3 text-neutral-700">{products.filter((p) => p.categoryIds.includes(c.id)).length}</td>
                <td className="px-4 py-3"><span className={`badge ${c.type === "occasion" ? "bg-blush-soft text-blush-deep" : "bg-sage-soft text-sage-deep"}`}>{c.type === "occasion" ? "Occasion" : "Collection"}</span></td>
                <td className="px-4 py-3"><Toggle label={`${c.name} visible in store`} checked={c.visible} onChange={(v) => patch(c.id, { visible: v, featured: v ? c.featured : false })} /></td>
                <td className="px-4 py-3"><Toggle label={`${c.name} on home page`} checked={c.featured} disabled={!c.visible} onChange={(v) => patch(c.id, { featured: v })} /></td>
                <td className="px-4 py-3">
                  <div className="flex justify-end gap-1">
                    <button className="grid h-10 w-10 place-items-center rounded hover:bg-neutral-100" aria-label={`Edit ${c.name}`} onClick={() => setEditing({ ...c })}><Pencil size={16} /></button>
                    <button className="grid h-10 w-10 place-items-center rounded text-red-700 hover:bg-red-50" aria-label={`Delete ${c.name}`} onClick={() => confirm(`Delete ${c.name}?`) && setList((l) => l.filter((x) => x.id !== c.id))}><Trash2 size={16} /></button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-neutral-600">Use the arrows to set the order collections appear in on the home page. Hidden occasions can&apos;t be featured on the home page.</p>

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? "Edit occasion" : "New occasion"}
        footer={<><button className="abtn-light" onClick={() => setEditing(null)}>Cancel</button><button className="abtn-dark" onClick={save} disabled={!editing?.name}>Save</button></>}>
        {editing && (
          <div className="space-y-5">
            <div><label htmlFor="cat-name" className="label">Name</label><input id="cat-name" className="input" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value, slug: editing.id ? editing.slug : slugify(e.target.value) })} placeholder="e.g. Birthday" /></div>
            <div><label htmlFor="cat-slug" className="label">URL handle</label><div className="flex items-center rounded-lg border border-neutral-300 text-sm focus-within:border-ink"><span className="px-3 text-neutral-600">/collections/</span><input id="cat-slug" className="min-w-0 flex-1 py-2 pr-3 outline-none" value={editing.slug} onChange={(e) => setEditing({ ...editing, slug: slugify(e.target.value) })} /></div></div>
            <div><label htmlFor="cat-desc" className="label">Description <span className="font-normal text-neutral-600">(used for SEO)</span></label><textarea id="cat-desc" rows={3} className="input" value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })} /></div>
            <div><p className="label">Cover image</p>
              <div className="flex items-center gap-4">
                <div className="relative h-[90px] w-[72px] overflow-hidden rounded bg-cream"><Image src={editing.image} alt="Cover image preview" fill sizes="72px" className="object-cover" unoptimized={editing.image.startsWith("blob:")} /></div>
                <label className="abtn-light cursor-pointer focus-within:ring-2 focus-within:ring-ink">
                  <ImagePlus size={16} /> Upload image
                  <input type="file" accept="image/*" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) setEditing({ ...editing, image: URL.createObjectURL(f) }); }} />
                </label>
              </div>
            </div>
            <div><label htmlFor="cat-type" className="label">Type</label>
              <select id="cat-type" className="input" value={editing.type} onChange={(e) => setEditing({ ...editing, type: e.target.value as Category["type"] })}><option value="occasion">Occasion (Birthday, Anniversary…)</option><option value="collection">Collection (Wall Art…)</option></select>
            </div>
            <div className="flex items-center justify-between gap-3 rounded-lg border p-3"><div><p className="text-sm font-medium">Visible in store</p><p className="text-xs text-neutral-600">Show this category in the store and the sitemap</p></div><Toggle label="Visible in store" checked={editing.visible} onChange={(v) => setEditing({ ...editing, visible: v, featured: v ? editing.featured : false })} /></div>
            <div className="flex items-center justify-between gap-3 rounded-lg border p-3"><div><p className="text-sm font-medium">Feature on home page</p><p className="text-xs text-neutral-600">Appears under “Shop by Occasion”</p></div><Toggle label="Feature on home page" checked={editing.featured} disabled={!editing.visible} onChange={(v) => setEditing({ ...editing, featured: v })} /></div>
          </div>
        )}
      </Modal>
    </>
  );
}
