"use client";
import { useId } from "react";
import { useDismiss } from "@/components/ui/useDismiss";

/** "Printing starts after approval": a last check before the customer approves. Esc or Go back closes it. */
export function ApproveDialog({ open, busy, onCancel, onConfirm }: { open: boolean; busy: boolean; onCancel: () => void; onConfirm: () => void }) {
  const id = useId();
  const ref = useDismiss<HTMLDivElement>(open, onCancel);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center" onClick={onCancel}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={`${id}-title`} aria-describedby={`${id}-text`}
        className="w-full max-w-md bg-white p-6 outline-none" onClick={(e) => e.stopPropagation()}>
        <h2 id={`${id}-title`} className="text-lg font-medium">Approve this design?</h2>
        <p id={`${id}-text`} className="mt-2 text-sm text-neutral-700">Printing starts after approval, so the design can&apos;t be changed afterwards. Please check names, dates and spelling.</p>
        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button type="button" className="btn-outline min-h-12" onClick={onCancel}>Go back</button>
          <button type="button" className="btn-primary min-h-12" disabled={busy} onClick={onConfirm}>Approve and print</button>
        </div>
      </div>
    </div>
  );
}
