"use client";
import { Plus, Trash2 } from "lucide-react";
import { Toggle } from "@/components/ui/admin";
import type { AdminOptionsDto } from "@/shared/catalog";
import { toRupees } from "./save-status";

/** One frame type being edited. `prices` is rupees per size id; a missing or empty entry means "not offered in that size". */
export type FrameTypeRow = { key: string; id: string | null; name: string; description: string; prices: Record<string, number | null>; active: boolean };

export const frameTypeRows = (o: AdminOptionsDto): FrameTypeRow[] =>
  o.frameTypes.map((t) => ({
    key: t.id, id: t.id, name: t.name, description: t.description, active: t.active,
    prices: Object.fromEntries(t.prices.map((p) => [p.sizeId, toRupees(p.priceCents)])),
  }));

interface Props {
  readonly rows: readonly FrameTypeRow[];
  /** Saved sizes only: a new size needs saving before a frame type can be priced for it. */
  readonly sizes: readonly { readonly id: string; readonly label: string; readonly active: boolean }[];
  readonly canEdit: boolean;
  readonly onAdd: () => void;
  readonly onChange: (key: string, patch: Partial<FrameTypeRow>) => void;
  readonly onRemove: (row: FrameTypeRow) => void;
}

/**
 * "Frame types" on Sizes & Frames: mats, glass, wood… Each has a price per size, added to the
 * size price when the customer picks it. Products choose which types they offer on their own page.
 */
export function FrameTypesSection({ rows, sizes, canEdit, onAdd, onChange, onRemove }: Props) {
  const setPrice = (row: FrameTypeRow, sizeId: string, raw: string) => onChange(row.key, { prices: { ...row.prices, [sizeId]: raw === "" ? null : Number(raw) } });
  return (
    <section className="card mt-6 overflow-hidden" aria-labelledby="frame-types-title">
      <div className="flex flex-wrap items-center justify-between gap-3 p-5">
        <div>
          <h2 id="frame-types-title" className="font-semibold">Frame types</h2>
          <p className="text-xs text-neutral-600">Mats, glass, wood and so on. Enter the extra price for each size it comes in; leave a size empty if it isn&apos;t offered there. Tick the types each product offers on its product page.</p>
        </div>
        {canEdit && <button className="abtn-light" onClick={onAdd}><Plus size={15} /> Add frame type</button>}
      </div>
      {rows.length === 0 ? (
        <p className="px-5 pb-5 text-sm text-neutral-600">No frame types yet. Products without frame types are sold as they are.</p>
      ) : (
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="bg-neutral-50 text-left text-xs uppercase tracking-wider text-neutral-600">
              <tr>
                <th className="px-4 py-2.5">Name & description</th>
                {sizes.map((s) => <th key={s.id} className="px-2 py-2.5 whitespace-nowrap">{s.label}{!s.active && <span className="normal-case tracking-normal"> (off)</span>} +Rs</th>)}
                <th className="px-4 py-2.5">Active</th>
                <th className="px-4 py-2.5"><span className="sr-only">Delete</span></th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((t) => (
                <tr key={t.key} className="align-top">
                  <td className="px-4 py-2">
                    <input aria-label="Frame type name" className="input min-w-36 !py-1.5 font-medium" value={t.name} onChange={(e) => onChange(t.key, { name: e.target.value })} />
                    <input aria-label={`${t.name} description`} className="input mt-1.5 !py-1.5 text-xs" value={t.description} placeholder="Short description for customers" maxLength={160} onChange={(e) => onChange(t.key, { description: e.target.value })} />
                  </td>
                  {sizes.map((s) => (
                    <td key={s.id} className="px-2 py-2">
                      <input type="number" min={0} step={0.01} inputMode="decimal" placeholder="—" aria-label={`${t.name} price for ${s.label}, in rupees (empty: not offered)`}
                        className="input !py-1.5 w-24" value={t.prices[s.id] ?? ""} onChange={(e) => setPrice(t, s.id, e.target.value)} />
                    </td>
                  ))}
                  <td className="px-4 py-2"><Toggle label={`${t.name} active`} checked={t.active} disabled={!canEdit} onChange={(v) => onChange(t.key, { active: v })} /></td>
                  <td className="px-4 py-2">{canEdit && <button aria-label={`Delete ${t.name}`} className="grid h-10 w-10 place-items-center rounded text-red-700 hover:bg-red-50" onClick={() => onRemove(t)}><Trash2 size={15} /></button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
