"use client";
import { X } from "lucide-react";
import { sizeDims } from "@/shared/catalog";
import { useDismiss } from "@/components/ui/useDismiss";

/** Visual size comparison: frames drawn to scale next to a 5'4" person silhouette. */
type GuideSize = { readonly id: string; readonly label: string; readonly widthIn: number; readonly heightIn: number };

export function FrameSizeGuide({ open, onClose, sizes }: { open: boolean; onClose: () => void; sizes: readonly GuideSize[] }) {
  const dialog = useDismiss<HTMLDivElement>(open, onClose);
  if (!open) return null;
  const scale = 7; // px per inch
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" onClick={onClose}>
      <div ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="size-guide-title"
        className="max-h-[90vh] w-full max-w-3xl overflow-y-auto bg-white p-5 outline-none sm:p-8" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 id="size-guide-title" className="h-display text-lg">Frame size guide</h2>
          <button onClick={onClose} aria-label="Close size guide" className="-mr-2 grid h-10 w-10 place-items-center"><X /></button>
        </div>
        <p className="mt-2 text-sm text-neutral-600">Frames shown to scale next to a 5′4″ person.</p>
        <div className="mt-6 flex items-end gap-5 overflow-x-auto border-b border-neutral-300 bg-cream px-6 pt-8" role="img" aria-label={`Frame sizes to scale: ${sizes.map((s) => `${s.label} ${sizeDims(s)}`).join(", ")}`}>
          <svg width={scale * 18} height={scale * 64} viewBox="0 0 18 64" className="shrink-0 fill-neutral-300" aria-hidden>
            <circle cx="9" cy="5" r="4.5" /><path d="M2 14 q7 -4 14 0 v22 h-3 v28 h-3.5 v-22 h-1 v22 h-3.5 v-28 h-3z" />
          </svg>
          {sizes.map((s) => (
            <div key={s.id} className="flex shrink-0 flex-col items-center gap-2 pb-3" aria-hidden>
              <div className="border-[3px] border-ink bg-white shadow-sm" style={{ width: s.widthIn * scale, height: s.heightIn * scale }} />
              <span className="text-[10px] uppercase tracking-[0.15em]">{s.label}</span>
            </div>
          ))}
        </div>
        <table className="mt-6 w-full text-sm">
          <thead><tr className="border-b text-left text-[11px] uppercase tracking-[0.15em] text-neutral-600"><th className="py-2 pr-2">Size</th><th className="py-2 pr-2">Print size</th><th className="py-2">Best for</th></tr></thead>
          <tbody>
            {sizes.map((s) => (
              <tr key={s.id} className="border-b last:border-0">
                <td className="py-2.5 pr-2 font-medium">{s.label}</td><td className="py-2.5 pr-2">{sizeDims(s)}</td>
                <td className="py-2.5 text-neutral-600">{s.widthIn < 9 ? "Desks & shelves" : s.widthIn < 13 ? "Shelves & small walls" : s.widthIn < 17 ? "Feature walls" : "Living-room statement piece"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-4 text-xs text-neutral-600">Tip: for Large and Statement sizes, please upload original photos (not screenshots or WhatsApp-compressed images).</p>
      </div>
    </div>
  );
}
