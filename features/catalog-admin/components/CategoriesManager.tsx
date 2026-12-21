"use client";
import Image from "next/image";
import { useState } from "react";
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from "lucide-react";
import { Modal, PageHeader, Toggle } from "@/components/ui/admin";
import { CATEGORY_LABELS, CATEGORY_TYPES, type AdminCategoryDto, type CategoryType, type ImageLibraryItemDto } from "@/shared/catalog";
import type { CreateCategoryInput, UpdateCategoryInput } from "@/shared/schemas/catalog";
import { errorFor, SaveToast, useCatalogSave, type CatalogAction } from "./save-status";
import { FieldError, orNull, SeoFields, SlugChangeNotice, slugify } from "./seo-fields";
import { CatalogImageUpload } from "./CatalogImageUpload";

type Draft = {
  id: string | null; savedSlug: string; live: boolean; name: string; slug: string; type: CategoryType; description: string;
  intro: string; outro: string; seoTitle: string; seoDescription: string; imageUploadId: string | null; imageUrl: string | null; visible: boolean; featured: boolean;
};

export interface CategoryActions {
  readonly create: CatalogAction<CreateCategoryInput, { readonly id: string; readonly slug: string }>;
  readonly update: CatalogAction<UpdateCategoryInput, { readonly id: string; readonly slug: string; readonly redirectedFrom: string | null }>;
  readonly reorder: CatalogAction<{ ids: string[] }, void>;
  readonly setVisibility: CatalogAction<{ id: string; visible: boolean }, void>;
  readonly setFeatured: CatalogAction<{ id: string; featured: boolean }, void>;
  readonly remove: CatalogAction<{ id: string }, void>;
}

const empty: Draft = { id: null, savedSlug: "", live: false, name: "", slug: "", type: "occasion", description: "", intro: "", outro: "", seoTitle: "", seoDescription: "", imageUploadId: null, imageUrl: null, visible: true, featured: false };
const draftOf = (c: AdminCategoryDto): Draft => ({
  id: c.id, savedSlug: c.slug, live: c.visible, name: c.name, slug: c.slug, type: c.type, description: c.description, intro: c.intro ?? "", outro: c.outro ?? "",
  seoTitle: c.seoTitle ?? "", seoDescription: c.seoDescription ?? "", imageUploadId: null, imageUrl: c.imageUrl, visible: c.visible, featured: c.featured,
});
const fieldsOf = (d: Draft): CreateCategoryInput => ({
  name: d.name, slug: d.slug, type: d.type, description: d.description, intro: orNull(d.intro), outro: orNull(d.outro),
  seoTitle: orNull(d.seoTitle), seoDescription: orNull(d.seoDescription), imageUploadId: d.imageUploadId, visible: d.visible, featured: d.visible && d.featured,
});

const HINTS: Record<CategoryType, string> = {
  occasion: "Personalised frames, e.g. Wedding, Graduation, Birthday.",
  collection: "Ready-made prints, e.g. Baby Wall Art, Kitchen Wall Art, Living Room Wall Art.",
};
/** The home page section each main category fills. */
const HOME_SECTION: Record<CategoryType, string> = { occasion: "Shop by occasion", collection: "Shop wall art" };

/** "Categories": the subcategories of Occasion and Wall Art. The owner edits (saved at once, live on the storefront); designers read. */
export function CategoriesManager({ categories, library, canEdit, actions }: {
  categories: readonly AdminCategoryDto[]; library: readonly ImageLibraryItemDto[]; canEdit: boolean; actions: CategoryActions;
}) {
  const [editing, setEditing] = useState<Draft | null>(null);
  const { pending, status, run } = useCatalogSave();
  const err = (field: string) => errorFor(status, field);

  // The saved order covers every category, so two neighbours in one table swap their places in the full list.
  const move = (c: AdminCategoryDto, other: AdminCategoryDto | undefined) => {
    if (!other) return;
    const ids = categories.map((x) => (x.id === c.id ? other.id : x.id === other.id ? c.id : x.id));
    run([() => actions.reorder({ ids })]);
  };
  const save = () => {
    if (!editing) return;
    const fields = fieldsOf(editing);
    const id = editing.id;
    run([async () => {
      const r = id ? await actions.update({ id, ...fields }) : await actions.create(fields);
      if (r.ok) setEditing(null);
      return r;
    }]);
  };

  return (
    <>
      <PageHeader title="Categories" subtitle="Add subcategories to Occasion and Wall Art, and choose which appear on the home page."
        actions={<SaveToast status={editing ? null : status} />} />
      {!canEdit && <p className="mb-4 text-sm text-neutral-600">You can view the categories. Only the owner can change them.</p>}

      <div className="space-y-8">
        {CATEGORY_TYPES.map((type) => (
          <SubcategoryTable key={type} type={type} categories={categories.filter((c) => c.type === type)} {...{ canEdit, pending, actions, run, move }}
            onAdd={() => setEditing({ ...empty, type })} onEdit={(c) => setEditing(draftOf(c))} />
        ))}
      </div>
      <p className="mt-3 text-xs text-neutral-600">Use the arrows to set the order they appear in on the home page. If none is on the home page, all visible ones are shown. Hidden subcategories can&apos;t be on the home page. A subcategory with products can&apos;t be deleted: hide it instead.</p>

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? (canEdit ? "Edit subcategory" : editing.name) : "New subcategory"}
        footer={<><SaveToast status={editing ? status : null} /><button className="abtn-light" onClick={() => setEditing(null)}>{canEdit ? "Cancel" : "Close"}</button>{canEdit && <button className="abtn-dark" onClick={save} disabled={pending || !editing?.name}>{pending ? "Saving…" : "Save"}</button>}</>}>
        {editing && <CategoryForm draft={editing} setDraft={setEditing} library={library} readOnly={!canEdit || pending} err={err} />}
      </Modal>
    </>
  );
}

/** One main category with its subcategories in display order. */
function SubcategoryTable({ type, categories, canEdit, pending, actions, run, move, onAdd, onEdit }: {
  type: CategoryType; categories: readonly AdminCategoryDto[]; canEdit: boolean; pending: boolean; actions: CategoryActions;
  run: ReturnType<typeof useCatalogSave>["run"]; move: (c: AdminCategoryDto, other: AdminCategoryDto | undefined) => void;
  onAdd: () => void; onEdit: (c: AdminCategoryDto) => void;
}) {
  const label = CATEGORY_LABELS[type];
  return (
    <section aria-labelledby={`categories-${type}`}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div><h2 id={`categories-${type}`} className="font-semibold">{label}</h2><p className="text-xs text-neutral-600">{HINTS[type]}</p></div>
        {canEdit && <button className="abtn-dark" onClick={onAdd} aria-label={`Add ${label} subcategory`}><Plus size={16} /> Add subcategory</button>}
      </div>
      <div className="card relative overflow-x-auto">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="bg-neutral-50 text-left text-xs uppercase tracking-wider text-neutral-600">
            <tr><th className="w-20 px-2 py-3"><span className="sr-only">Order</span></th><th className="px-4 py-3">Subcategory</th><th className="px-4 py-3">Products</th><th className="px-4 py-3">Visible in store</th><th className="px-4 py-3">On home page</th><th className="px-4 py-3"><span className="sr-only">Actions</span></th></tr>
          </thead>
          <tbody className="divide-y">
            {categories.map((c, i) => (
              <tr key={c.id} className="hover:bg-neutral-50">
                <td className="px-2">
                  {canEdit && <div className="flex">
                    <button className="grid h-10 w-10 place-items-center rounded text-neutral-600 hover:bg-neutral-100 disabled:opacity-30" disabled={pending || i === 0} onClick={() => move(c, categories[i - 1])} aria-label={`Move ${c.name} up`}><ArrowUp size={15} /></button>
                    <button className="grid h-10 w-10 place-items-center rounded text-neutral-600 hover:bg-neutral-100 disabled:opacity-30" disabled={pending || i === categories.length - 1} onClick={() => move(c, categories[i + 1])} aria-label={`Move ${c.name} down`}><ArrowDown size={15} /></button>
                  </div>}
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <div className="relative h-12 w-10 overflow-hidden rounded bg-cream">{c.imageUrl && <Image src={c.imageUrl} alt="" fill sizes="40px" className="object-cover" />}</div>
                    <div><p className="font-medium">{c.name}</p><p className="text-xs text-neutral-600">/collections/{c.slug}</p></div>
                  </div>
                </td>
                <td className="px-4 py-3 text-neutral-700">{c.productCount}</td>
                <td className="px-4 py-3"><Toggle label={`${c.name} visible in store`} checked={c.visible} disabled={!canEdit || pending} onChange={(v) => run([() => actions.setVisibility({ id: c.id, visible: v })])} /></td>
                <td className="px-4 py-3"><Toggle label={`${c.name} on home page`} checked={c.featured} disabled={!canEdit || pending || !c.visible} onChange={(v) => run([() => actions.setFeatured({ id: c.id, featured: v })])} /></td>
                <td className="px-4 py-3">
                  <div className="flex justify-end gap-1">
                    <button className="grid h-10 w-10 place-items-center rounded hover:bg-neutral-100" aria-label={`${canEdit ? "Edit" : "View"} ${c.name}`} onClick={() => onEdit(c)}><Pencil size={16} /></button>
                    {canEdit && <button className="grid h-10 w-10 place-items-center rounded text-red-700 hover:bg-red-50" aria-label={`Delete ${c.name}`} disabled={pending} onClick={() => window.confirm(`Delete ${c.name}?`) && run([() => actions.remove({ id: c.id })])}><Trash2 size={16} /></button>}
                  </div>
                </td>
              </tr>
            ))}
            {categories.length === 0 && <tr><td colSpan={6} className="px-4 py-10 text-center text-neutral-600">No subcategories yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function CategoryForm({ draft: d, setDraft, library, readOnly, err }: {
  draft: Draft; setDraft: (d: Draft) => void; library: readonly ImageLibraryItemDto[]; readOnly: boolean; err: (field: string) => string | undefined;
}) {
  const set = (p: Partial<Draft>) => setDraft({ ...d, ...p });
  return (
    <fieldset disabled={readOnly} className="space-y-5">
      <div><label htmlFor="cat-name" className="label">Name</label><input id="cat-name" className="input" value={d.name} aria-describedby="cat-name-err" onChange={(e) => set({ name: e.target.value, slug: d.id ? d.slug : slugify(e.target.value) })} placeholder="e.g. Birthday" /><FieldError id="cat-name-err" message={err("name")} /></div>
      <div><label htmlFor="cat-slug" className="label">URL handle</label><div className="flex items-center rounded-lg border border-neutral-300 text-sm focus-within:border-ink"><span className="px-3 text-neutral-600">/collections/</span><input id="cat-slug" className="min-w-0 flex-1 py-2 pr-3 outline-none" value={d.slug} aria-describedby="cat-slug-err" onChange={(e) => set({ slug: slugify(e.target.value) })} /></div>
        <FieldError id="cat-slug-err" message={err("slug")} /><SlugChangeNotice live={d.live} saved={d.savedSlug} current={d.slug} base="/collections/" /></div>
      <div><label htmlFor="cat-desc" className="label">Description</label><textarea id="cat-desc" rows={3} className="input" maxLength={500} value={d.description} aria-describedby="cat-desc-err" onChange={(e) => set({ description: e.target.value })} /><FieldError id="cat-desc-err" message={err("description")} /></div>
      <div><label htmlFor="cat-intro" className="label">Intro <span className="font-normal text-neutral-600">(optional, above the products)</span></label><textarea id="cat-intro" rows={2} className="input" value={d.intro} onChange={(e) => set({ intro: e.target.value })} /></div>
      <div><label htmlFor="cat-outro" className="label">Closing text <span className="font-normal text-neutral-600">(optional, below the products)</span></label><textarea id="cat-outro" rows={2} className="input" value={d.outro} onChange={(e) => set({ outro: e.target.value })} /></div>
      <SeoFields idPrefix="cat" title={d.seoTitle} description={d.seoDescription} onChange={({ title, description }) => set({ seoTitle: title, seoDescription: description })} errors={{ title: err("seoTitle"), description: err("seoDescription") }} />
      <div><label htmlFor="cat-cover" className="label">Cover image</label>
        <div className="flex items-center gap-4">
          <div className="relative h-[90px] w-[72px] shrink-0 overflow-hidden rounded bg-cream">{d.imageUrl && <Image src={d.imageUrl} alt="Cover image preview" fill sizes="72px" className="object-cover" />}</div>
          <select id="cat-cover" className="input" value={d.imageUploadId ?? ""} aria-describedby="cat-cover-err" onChange={(e) => { const pick = library.find((x) => x.uploadId === e.target.value); set({ imageUploadId: pick?.uploadId ?? null, imageUrl: pick?.url ?? d.imageUrl }); }}>
            <option value="">{d.imageUrl ? "Keep the current image" : "Choose an image…"}</option>
            {library.map((x) => <option key={x.uploadId} value={x.uploadId}>{x.name}</option>)}
          </select>
        </div>
        <FieldError id="cat-cover-err" message={err("imageUploadId")} />
        <p className="mt-1 text-xs text-neutral-600">Portrait, 4:5 (for example 1200 × 1500 px). The name is written over the middle of the picture.</p>
        <div className="mt-2"><CatalogImageUpload purpose="category_image" disabled={readOnly} /></div>
      </div>
      <div><label htmlFor="cat-type" className="label">Main category</label>
        <select id="cat-type" className="input" value={d.type} onChange={(e) => set({ type: e.target.value === "collection" ? "collection" : "occasion" })}>{CATEGORY_TYPES.map((t) => <option key={t} value={t}>{CATEGORY_LABELS[t]}</option>)}</select>
      </div>
      <div className="flex items-center justify-between gap-3 rounded-lg border p-3"><div><p className="text-sm font-medium">Visible in store</p><p className="text-xs text-neutral-600">Show this subcategory in the store and the sitemap</p></div><Toggle label="Visible in store" checked={d.visible} disabled={readOnly} onChange={(v) => set({ visible: v, featured: v ? d.featured : false })} /></div>
      <div className="flex items-center justify-between gap-3 rounded-lg border p-3"><div><p className="text-sm font-medium">Feature on home page</p><p className="text-xs text-neutral-600">Appears under “{HOME_SECTION[d.type]}”</p></div><Toggle label="Feature on home page" checked={d.featured} disabled={readOnly || !d.visible} onChange={(v) => set({ featured: v })} /></div>
    </fieldset>
  );
}
