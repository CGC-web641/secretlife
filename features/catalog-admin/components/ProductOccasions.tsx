"use client";
import type { AdminCategoryDto } from "@/shared/catalog";
import { FieldError } from "./seo-fields";

/**
 * Where customers find the product. Separate from the product type: either type can be in any
 * occasion, and in several. Warns (without blocking the save) when an active product is in none
 * that customers can see.
 */
export function ProductOccasions({ categories, selected, active, onChange, error }: {
  categories: readonly AdminCategoryDto[]; selected: readonly string[]; active: boolean;
  onChange: (ids: string[]) => void; error: string | undefined;
}) {
  const toggle = (id: string) => onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  const findable = categories.some((c) => c.visible && selected.includes(c.id));
  return (
    <section>
      <h3 id="pf-occasions" className="text-sm font-semibold">Which occasions should this appear under?</h3>
      <p className="mb-3 mt-1 text-xs text-neutral-600">Customers browse these in the store. Choose as many as fit; add new ones on the Occasions page.</p>
      <div className="flex flex-wrap gap-2" role="group" aria-labelledby="pf-occasions">
        {categories.map((c) => {
          const on = selected.includes(c.id);
          return (
            <button type="button" key={c.id} aria-pressed={on} onClick={() => toggle(c.id)} className={`rounded-full border px-3 py-2 text-xs ${on ? "border-ink bg-ink text-white" : "border-neutral-300"}`}>
              {c.name}{!c.visible && " (hidden)"}
            </button>
          );
        })}
      </div>
      <p role="status" className="mt-2 text-xs text-amber-700">
        {active && !findable ? "This product is active but isn't in any visible occasion, so customers browsing by occasion won't find it." : null}
      </p>
      <FieldError id="pf-occasions-err" message={error} />
    </section>
  );
}
