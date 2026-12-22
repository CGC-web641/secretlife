"use client";
import { LIMITS } from "@/shared/schemas/catalog";
import type { ProductDraft } from "./product-draft";
import { FieldError } from "./seo-fields";

/** Wall art stock: orders lower the count, and "Sold out" stops orders whatever the count is (ADR 0033). */
export function StockFields({ p, set, err }: { p: ProductDraft; set: (p: ProductDraft) => void; err: (field: string) => string | undefined }) {
  return (
    <section>
      <h3 className="mb-3 text-sm font-semibold">Stock</h3>
      <div className="grid gap-4 md:grid-cols-2">
        <div><label htmlFor="pf-stock" className="label">Availability</label>
          <select id="pf-stock" className="input" value={p.soldOut ? "sold_out" : "in_stock"} aria-describedby="pf-stock-note" onChange={(e) => set({ ...p, soldOut: e.target.value === "sold_out" })}>
            <option value="in_stock">In stock</option><option value="sold_out">Sold out</option>
          </select>
          <p id="pf-stock-note" className="mt-1 text-xs text-neutral-600">Choose Sold out to stop orders, whatever the quantity is: customers can add it to the cart but can&apos;t check out, and they don&apos;t see the quantity.</p>
        </div>
        <div><label htmlFor="pf-quantity" className="label">Quantity available</label>
          <input id="pf-quantity" type="number" inputMode="numeric" min={0} max={LIMITS.stockQuantity.max} step={1} className="input" value={p.stockQuantity} aria-describedby="pf-quantity-note pf-quantity-err" onChange={(e) => set({ ...p, stockQuantity: e.target.value })} />
          <p id="pf-quantity-note" className="mt-1 text-xs text-neutral-600">Each order lowers it, and customers can&apos;t order more than this. At 0 the shop shows “Sold out” until you add more. Leave empty for no limit.</p>
          <FieldError id="pf-quantity-err" message={err("details.stockQuantity") ?? err("details.soldOut")} />
        </div>
      </div>
    </section>
  );
}
