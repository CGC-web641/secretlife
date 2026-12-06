"use client";
import Image from "next/image";
import { useState } from "react";
import { GripVertical, ImagePlus, Pencil, Plus, Trash2 } from "lucide-react";
import { categories as seed, products, type Category } from "@/lib/data";
import { Modal, PageHeader, Toggle } from "@/components/admin/ui";

const empty: Category = { id: "", name: "", slug: "", type: "occasion", description: "", image: "/placeholders/f-family-white.svg", visible: true, featured: false };
const slugify = (s: string) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

export default function CategoriesPage() {
  const [list, setList] = useState<Category[]>(seed);
  const [editing, setEditing] = useState<Category | null>(null);
  const patch = (id: string, p: Partial<Category>) => setList((l) => l.map((c) => (c.id === id ? { ...c, ...p } : c)));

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

      <div className="card overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-neutral-50 text-left text-xs uppercase tracking-wider text-neutral-500">
            <tr><th className="w-8" /><th className="px-4 py-3">Category</th><th className="px-4 py-3">Products</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">Visible in store</th><th className="px-4 py-3">On home page</th><th className="px-4 py-3" /></tr>
          </thead>
          <tbody className="divide-y">
            {list.map((c) => (
              <tr key={c.id} className="hover:bg-neutral-50">
                <td className="pl-3 text-neutral-300"><GripVertical size={16} /></td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <div className="relative h-12 w-10 overflow-hidden rounded bg-cream"><Image src={c.image} alt="" fill sizes="40px" className="object-cover" /></div>
                    <div><p className="font-medium">{c.name}</p><p className="text-xs text-neutral-500">/collections/{c.slug}</p></div>
                  </div>
                </td>
                <td className="px-4 py-3 text-neutral-600">{products.filter((p) => p.categoryIds.includes(c.id)).length}</td>
                <td className="px-4 py-3"><span className={`badge ${c.type === "occasion" ? "bg-blush-soft text-blush-deep" : "bg-sage-soft text-sage-deep"}`}>{c.type === "occasion" ? "Occasion" : "Collection"}</span></td>
                <td className="px-4 py-3"><Toggle label="Visible" checked={c.visible} onChange={(v) => patch(c.id, { visible: v, featured: v ? c.featured : false })} /></td>
                <td className="px-4 py-3"><Toggle label="Featured" checked={c.featured} onChange={(v) => patch(c.id, { featured: v })} /></td>
                <td className="px-4 py-3">
                  <div className="flex justify-end gap-1">
                    <button className="rounded p-2 hover:bg-neutral-100" aria-label="Edit" onClick={() => setEditing({ ...c })}><Pencil size={16} /></button>
                    <button className="rounded p-2 text-red-600 hover:bg-red-50" aria-label="Delete" onClick={() => confirm(`Delete ${c.name}?`) && setList((l) => l.filter((x) => x.id !== c.id))}><Trash2 size={16} /></button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-neutral-500">Drag rows to reorder how collections appear in the navigation and on the home page.</p>

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? "Edit occasion" : "New occasion"}
        footer={<><button className="abtn-light" onClick={() => setEditing(null)}>Cancel</button><button className="abtn-dark" onClick={save} disabled={!editing?.name}>Save</button></>}>
        {editing && (
          <div className="space-y-5">
            <div><label className="label">Name</label><input className="input" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value, slug: editing.id ? editing.slug : slugify(e.target.value) })} placeholder="e.g. Birthday" /></div>
            <div><label className="label">URL handle</label><div className="flex items-center rounded-lg border border-neutral-300 text-sm"><span className="px-3 text-neutral-400">/collections/</span><input className="flex-1 py-2 pr-3 outline-none" value={editing.slug} onChange={(e) => setEditing({ ...editing, slug: slugify(e.target.value) })} /></div></div>
            <div><label className="label">Description <span className="text-neutral-400">(used for SEO)</span></label><textarea rows={3} className="input" value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })} /></div>
            <div><label className="label">Cover image</label>
              <div className="flex items-center gap-4">
                <div className="relative h-[90px] w-[72px] overflow-hidden rounded bg-cream"><Image src={editing.image} alt="" fill sizes="72px" className="object-cover" /></div>
                <button className="abtn-light"><ImagePlus size={16} /> Upload image</button>
              </div>
            </div>
            <div><label className="label">Type</label>
              <select className="input" value={editing.type} onChange={(e) => setEditing({ ...editing, type: e.target.value as Category["type"] })}><option value="occasion">Occasion (Birthday, Anniversary…)</option><option value="collection">Collection (Wall Art…)</option></select>
            </div>
            <div className="flex items-center justify-between rounded-lg border p-3"><div><p className="text-sm font-medium">Visible in store</p><p className="text-xs text-neutral-500">Show this category in the navigation</p></div><Toggle checked={editing.visible} onChange={(v) => setEditing({ ...editing, visible: v })} /></div>
            <div className="flex items-center justify-between rounded-lg border p-3"><div><p className="text-sm font-medium">Feature on home page</p><p className="text-xs text-neutral-500">Appears under “Shop by Occasion”</p></div><Toggle checked={editing.featured} onChange={(v) => setEditing({ ...editing, featured: v })} /></div>
          </div>
        )}
      </Modal>
    </>
  );
}
