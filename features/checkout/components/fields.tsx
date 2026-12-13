"use client";
import { useId } from "react";
import { Pencil } from "lucide-react";

export function Field({ label, error, required, id, ...props }: { label: string; error?: string; required?: boolean } & React.InputHTMLAttributes<HTMLInputElement>) {
  const auto = useId();
  const inputId = id ?? auto;
  return (
    <div data-error={error ? true : undefined}>
      <label htmlFor={inputId} className="mb-1 block text-xs text-neutral-700">{label}{required && <span className="text-blush-deep" aria-hidden> *</span>}</label>
      <input id={inputId} required={required} aria-invalid={error ? true : undefined} aria-describedby={error ? `${inputId}-error` : undefined} {...props}
        className={`w-full border bg-white px-3 py-3 text-sm outline-none focus:border-ink ${error ? "border-blush-deep" : "border-neutral-300"}`} />
      {error && <span id={`${inputId}-error`} className="mt-1 block text-xs text-blush-deep">{error}</span>}
    </div>
  );
}

export function Review({ label, value, onEdit }: { label: string; value: string; onEdit: () => void }) {
  return (
    <div className="flex flex-wrap items-start gap-x-4 gap-y-1 px-4 py-3">
      <span className="w-24 shrink-0 text-neutral-600">{label}</span>
      <span className="min-w-0 flex-1 break-words">{value || "—"}</span>
      <button type="button" onClick={onEdit} className="flex items-center gap-1 py-1 text-xs link-underline" aria-label={`Change ${label.toLowerCase()}`}><Pencil size={11} />Change</button>
    </div>
  );
}

export type PayMethod = "card" | "cod" | "bank";

export function PayOption({ id, current, set, icon: Icon, title, note, children }: {
  id: PayMethod; current: string; set: (v: PayMethod) => void; icon: React.ComponentType<{ size?: number }>; title: string; note: string; children: React.ReactNode;
}) {
  const on = current === id;
  return (
    <div className={on ? "bg-cream/50" : ""}>
      <label className="flex cursor-pointer items-center gap-3 px-4 py-4">
        <input type="radio" name="pay" checked={on} onChange={() => set(id)} className="h-4 w-4 accent-ink" />
        <Icon size={18} />
        <span className="flex-1"><span className="block text-sm">{title}</span><span className="block text-xs text-neutral-600">{note}</span></span>
      </label>
      {on && <div className="border-t bg-white px-4 py-4 sm:px-12">{children}</div>}
    </div>
  );
}
