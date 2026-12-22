"use client";
import Image from "next/image";
import { useMemo, useState } from "react";
import { Archive, Copy, Images, Pencil, Plus, Search } from "lucide-react";
import { Modal, PageHeader } from "@/components/ui/admin";
import { CATEGORY_LABELS, CATEGORY_TYPES, type AdminCategoryDto, type AdminOptionsDto, type AdminProductDto, type ImageLibraryItemDto, type ProductSaveResultDto } from "@/shared/catalog";
import { formatLkr } from "@/shared/format";
import type { SaveProductInput } from "@/shared/schemas/catalog";
import { blankDraft, draftOf, saveInputOf, type ProductDraft } from "./product-draft";
import { ProductForm } from "./ProductForm";
import { errorFor, SaveToast, useCatalogSave, type CatalogAction } from "./save-status";

export interface ProductActions {
  readonly save: CatalogAction<SaveProductInput, ProductSaveResultDto>;
  readonly archive: CatalogAction<{ id: string }, void>;
  readonly duplicate: CatalogAction<{ id: string }, { readonly id: string; readonly slug: string }>;
}
type Tab = "all" | "personalised" | "wall_art" | "offers" | "draft" | "archived";

const STATUS_BADGE = { active: ["Active", "bg-sage-soft text-sage-deep"], draft: ["Draft", "bg-neutral-100 text-neutral-600"], archived: ["Archived", "bg-neutral-100 text-neutral-500"] } as const;
const inTab = (p: AdminProductDto, tab: Tab): boolean => {
  if (tab === "archived") return p.status === "archived";
  if (p.status === "archived") return false;
  if (tab === "offers") return p.discountPct !== null;
  if (tab === "draft") return p.status === "draft";
  return tab === "all" || p.kind === tab;
};
const fromCents = (p: AdminProductDto): number | null => (p.sizes.length ? Math.min(...p.sizes.map((s) => s.priceCents)) : null);

/** "Frames & Wall Art": the owner edits (each save is live on the storefront at once); designers read. */
export function ProductsManager({ products, categories, options, library, canEdit, actions }: {
  products: readonly AdminProductDto[]; categories: readonly AdminCategoryDto[]; options: AdminOptionsDto;
  library: readonly ImageLibraryItemDto[]; canEdit: boolean; actions: ProductActions;
}) {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("all");
  const [tab, setTab] = useState<Tab>("all");
  const [editing, setEditing] = useState<ProductDraft | null>(null);
  const { pending, status, run } = useCatalogSave();

  const filtered = useMemo(() => products.filter((p) =>
    (cat === "all" || p.categoryIds.includes(cat)) && p.name.toLowerCase().includes(q.toLowerCase()) && inTab(p, tab),
  ), [products, q, cat, tab]);
  const tabs: { k: Tab; l: string }[] = [
    { k: "all", l: "All" }, { k: "personalised", l: "Personalised" }, { k: "wall_art", l: "Wall art" },
    { k: "offers", l: "On offer" }, { k: "draft", l: "Draft" }, { k: "archived", l: "Archived" },
  ];

  const save = () => {
    if (!editing) return;
    const input = saveInputOf(editing);
    let moved: string | null = null;
    run([async () => {
      const r = await actions.save(input);
      if (r.ok) { moved = r.data.redirectedFrom; setEditing(null); }
      return r;
    }], () => (moved ? `/products/${moved} now redirects here` : undefined));
  };

  return (
    <>
      <PageHeader title="Frames & Wall Art" subtitle="Personalised frame templates (customers upload photos) and ready-made wall art."
        actions={<><SaveToast status={editing ? null : status} />{canEdit && <button className="abtn-dark" onClick={() => setEditing(blankDraft())}><Plus size={16} /> Add product</button>}</>} />
      {!canEdit && <p className="mb-4 text-sm text-neutral-600">You can view the products. Only the owner can change them.</p>}

      <div className="card">
        <div className="flex flex-wrap items-center gap-3 border-b p-3">
          <div className="flex flex-wrap gap-1" role="group" aria-label="Product type">
            {tabs.map((t) => (
              <button key={t.k} onClick={() => setTab(t.k)} aria-pressed={tab === t.k} className={`min-h-10 rounded-lg px-3 py-1.5 text-sm ${tab === t.k ? "bg-neutral-900 text-white" : "text-neutral-700 hover:bg-neutral-100"}`}>{t.l} <span className="opacity-70">{products.filter((p) => inTab(p, t.k)).length}</span></button>
            ))}
          </div>
          <div className="flex w-full flex-wrap gap-2 sm:ml-auto sm:w-auto sm:flex-nowrap">
            <div className="relative w-full sm:w-56"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500" aria-hidden /><input type="search" aria-label="Search products" className="input pl-9" placeholder="Search products" value={q} onChange={(e) => setQ(e.target.value)} /></div>
            <select aria-label="Filter by subcategory" className="input w-full sm:w-44" value={cat} onChange={(e) => setCat(e.target.value)}><option value="all">All subcategories</option>
              {CATEGORY_TYPES.map((type) => <optgroup key={type} label={CATEGORY_LABELS[type]}>{categories.filter((c) => c.type === type).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>)}
            </select>
          </div>
        </div>
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[860px] text-sm">
            <thead className="bg-neutral-50 text-left text-xs uppercase tracking-wider text-neutral-600">
              <tr><th className="px-4 py-3">Product</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">Subcategories</th><th className="px-4 py-3">Sizes</th><th className="px-4 py-3">Frame colours</th><th className="px-4 py-3 text-right">From</th><th className="px-4 py-3">Status</th><th className="px-4 py-3"><span className="sr-only">Actions</span></th></tr>
            </thead>
            <tbody className="divide-y">
              {filtered.map((p) => {
                const from = fromCents(p);
                const [label, badge] = STATUS_BADGE[p.status];
                return (
                  <tr key={p.id} className="hover:bg-neutral-50">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="relative h-14 w-11 shrink-0 overflow-hidden rounded bg-cream">{p.images[0] && <Image src={p.images[0].url} alt="" fill sizes="44px" className="object-cover" />}</div>
                        <div>
                          <p className="font-medium">{p.name}</p>
                          <div className="mt-0.5 flex gap-1">
                            {p.isNew && <span className="badge bg-ink text-white">New</span>}
                            {p.discountPct !== null && <span className="badge bg-blush-soft text-blush-deep">-{p.discountPct}%</span>}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {p.kind === "personalised"
                        ? <span className="inline-flex items-center gap-1 whitespace-nowrap text-neutral-700"><Images size={14} /> {p.photoSlots} photo{p.photoSlots > 1 ? "s" : ""}</span>
                        : <><span className="block whitespace-nowrap text-neutral-600">Wall art</span><StockBadge soldOut={p.soldOut} quantity={p.stockQuantity} /></>}
                    </td>
                    <td className="max-w-[180px] px-4 py-3 text-neutral-600">{p.categoryIds.map((id) => categories.find((c) => c.id === id)?.name).filter(Boolean).join(", ")}</td>
                    <td className="px-4 py-3"><div className="flex flex-wrap gap-1">{p.sizes.map((s) => <span key={s.sizeId} className="badge bg-neutral-100 text-neutral-700">{options.sizes.find((f) => f.id === s.sizeId)?.label}</span>)}</div></td>
                    <td className="px-4 py-3"><div className="flex -space-x-1">{p.colourIds.map((id) => { const c = options.colours.find((x) => x.id === id); return c ? <span key={id} title={c.name} role="img" aria-label={c.name} className="h-5 w-5 rounded-full border-2 border-white ring-1 ring-neutral-300" style={{ background: c.hex }} /> : null; })}</div></td>
                    <td className="px-4 py-3 text-right tabular-nums">{from === null ? "—" : formatLkr(from)}</td>
                    <td className="px-4 py-3"><span className={`badge ${badge}`}>{label}</span></td>
                    <td className="px-4 py-3"><div className="flex justify-end gap-1">
                      <button className="grid h-10 w-10 place-items-center rounded hover:bg-neutral-100" aria-label={`${canEdit ? "Edit" : "View"} ${p.name}`} onClick={() => setEditing(draftOf(p))}><Pencil size={16} /></button>
                      {canEdit && <button className="grid h-10 w-10 place-items-center rounded hover:bg-neutral-100" aria-label={`Duplicate ${p.name}`} disabled={pending} onClick={() => run([() => actions.duplicate({ id: p.id })])}><Copy size={16} /></button>}
                      {canEdit && p.status !== "archived" && <button className="grid h-10 w-10 place-items-center rounded text-red-700 hover:bg-red-50" aria-label={`Archive ${p.name}`} disabled={pending} onClick={() => window.confirm(`Archive ${p.name}? It leaves the store; its link redirects to its collection. Past orders keep it.`) && run([() => actions.archive({ id: p.id })])}><Archive size={16} /></button>}
                    </div></td>
                  </tr>
                );
              })}
              {!filtered.length && <tr><td colSpan={8} className="px-4 py-12 text-center text-neutral-600">No products match your filters.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <Modal wide open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? (canEdit ? "Edit product" : editing.name) : "Add product"}
        footer={<><SaveToast status={editing ? status : null} /><button className="abtn-light" onClick={() => setEditing(null)}>{canEdit ? "Cancel" : "Close"}</button>{canEdit && <button className="abtn-dark" onClick={save} disabled={pending || !editing?.name}>{pending ? "Saving…" : "Save product"}</button>}</>}>
        {editing && <ProductForm p={editing} set={setEditing} readOnly={!canEdit || pending} err={(f) => errorFor(status, f)} categories={categories} options={options} library={library} />}
      </Modal>
    </>
  );
}

function StockBadge({ soldOut: marked, quantity }: { soldOut: boolean; quantity: number | null }) {
  const soldOut = marked || quantity === 0;
  return (
    <span className={`badge mt-1 whitespace-nowrap ${soldOut ? "bg-red-50 text-red-700" : "bg-sage-soft text-sage-deep"}`}>
      {soldOut ? "Sold out" : "In stock"}{quantity !== null && ` · ${quantity}`}
    </span>
  );
}
