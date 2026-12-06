"use client";
import { X } from "lucide-react";
import { useDismiss } from "@/components/useDismiss";

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div><h1 className="text-2xl font-semibold tracking-tight">{title}</h1>{subtitle && <p className="mt-1 text-sm text-neutral-600">{subtitle}</p>}</div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

/** Side drawer used for every admin form. Esc, the close button or a click outside closes it. */
export function Modal({ open, onClose, title, children, footer, wide = false }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; footer?: React.ReactNode; wide?: boolean }) {
  const dialog = useDismiss<HTMLDivElement>(open, onClose);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/30" onClick={onClose}>
      <div ref={dialog} tabIndex={-1} className={`flex h-full w-full ${wide ? "max-w-3xl" : "max-w-lg"} flex-col bg-white shadow-xl outline-none`} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <div className="flex items-center justify-between gap-4 border-b px-4 py-3 sm:px-6"><h2 id="modal-title" className="text-lg font-semibold">{title}</h2><button onClick={onClose} aria-label="Close" className="-mr-2 grid h-10 w-10 shrink-0 place-items-center rounded-lg hover:bg-neutral-100"><X size={20} /></button></div>
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t px-4 py-4 sm:px-6">{footer}</div>}
      </div>
    </div>
  );
}

export function Toggle({ checked, onChange, label, disabled = false }: { checked: boolean; onChange: (v: boolean) => void; label?: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)}
      className="relative inline-flex h-10 w-11 shrink-0 items-center disabled:cursor-not-allowed disabled:opacity-40">
      {/* 24px track inside a 40px-tall button, so the tap target stays large. */}
      <span aria-hidden className={`h-6 w-11 rounded-full transition ${checked ? "bg-sage-deep" : "bg-neutral-400"}`} />
      <span aria-hidden className={`absolute top-2.5 h-5 w-5 rounded-full bg-white shadow transition ${checked ? "left-[22px]" : "left-0.5"}`} />
    </button>
  );
}

export function Stat({ label, value, hint, accent }: { label: string; value: string; hint?: string; accent?: "blush" | "sage" }) {
  return (
    <div className="card p-5">
      <p className="text-xs font-medium uppercase tracking-wider text-neutral-600">{label}</p>
      <p className="mt-2 text-2xl font-semibold tabular-nums">{value}</p>
      {hint && <p className={`mt-1 text-xs ${accent === "blush" ? "text-blush-deep" : accent === "sage" ? "text-sage-deep" : "text-neutral-600"}`}>{hint}</p>}
    </div>
  );
}
