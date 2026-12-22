"use client";
import { CATEGORY_LABELS, CATEGORY_OF_KIND, type AdminCategoryDto, type ProductKind } from "@/shared/catalog";
import { FieldError } from "./seo-fields";

const CHOICES: readonly { readonly kind: ProductKind; readonly text: string }[] = [
  { kind: "personalised", text: "Personalised frame: the customer uploads photos; you design, print and frame." },
  { kind: "wall_art", text: "Ready-made print. No photos needed; you set the stock." },
];

/**
 * The product's main category (which also decides whether customers upload photos) and its
 * subcategories. Warns, without blocking the save, when an active product is in no subcategory
 * customers can see. A subcategory of the other main category is only listed while the product is
 * still in it, so it can be taken out.
 */
export function ProductCategory({ kind, onKind, categories, selected, active, onChange, error }: {
  kind: ProductKind; onKind: (kind: ProductKind) => void;
  categories: readonly AdminCategoryDto[]; selected: readonly string[]; active: boolean;
  onChange: (ids: string[]) => void; error: string | undefined;
}) {
  const type = CATEGORY_OF_KIND[kind];
  const listed = categories.filter((c) => c.type === type || selected.includes(c.id));
  const toggle = (id: string) => onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  const findable = categories.some((c) => c.visible && selected.includes(c.id));
  return (
    <>
      <section>
        <h3 id="pf-category" className="mb-3 text-sm font-semibold">Category</h3>
        <div className="grid gap-3 md:grid-cols-2" role="group" aria-labelledby="pf-category">
          {CHOICES.map((c) => (
            <button type="button" key={c.kind} onClick={() => onKind(c.kind)} aria-pressed={kind === c.kind}
              className={`rounded-lg border p-4 text-left ${kind === c.kind ? "border-ink ring-2 ring-ink/10" : "border-neutral-200"}`}>
              <p className="text-sm font-medium">{CATEGORY_LABELS[CATEGORY_OF_KIND[c.kind]]}</p><p className="mt-1 text-xs text-neutral-600">{c.text}</p>
            </button>
          ))}
        </div>
      </section>
      <section>
        <h3 id="pf-subcategories" className="text-sm font-semibold">Subcategories</h3>
        <p className="mb-3 mt-1 text-xs text-neutral-600">Customers browse these in the store. Choose as many as fit; add new ones on the Categories page.</p>
        <div className="flex flex-wrap gap-2" role="group" aria-labelledby="pf-subcategories">
          {listed.map((c) => {
            const on = selected.includes(c.id);
            return (
              <button type="button" key={c.id} aria-pressed={on} onClick={() => toggle(c.id)} className={`rounded-full border px-3 py-2 text-xs ${on ? "border-ink bg-ink text-white" : "border-neutral-300"}`}>
                {c.name}{c.type !== type && ` (${CATEGORY_LABELS[c.type]})`}{!c.visible && " (hidden)"}
              </button>
            );
          })}
          {listed.length === 0 && <p className="text-xs text-neutral-600">{CATEGORY_LABELS[type]} has no subcategories yet.</p>}
        </div>
        <p role="status" className="mt-2 text-xs text-amber-700">
          {active && !findable ? "This product is active but isn't in any visible subcategory, so customers browsing the categories won't find it." : null}
        </p>
        <FieldError id="pf-categories-err" message={error} />
      </section>
    </>
  );
}
