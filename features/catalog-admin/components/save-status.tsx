"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import type { ActionResult, FieldErrors } from "@/shared/action-result";

/** A catalogue server action, passed down from the page (plain-object input, validated on the server). */
export type CatalogAction<I, O> = (input: I) => Promise<ActionResult<O>>;

export type SaveStatus =
  | { readonly kind: "live"; readonly note?: string }
  | { readonly kind: "error"; readonly message: string; readonly fieldErrors: FieldErrors };

/**
 * Runs catalogue writes one after another, stops at the first failure, then refreshes the
 * server-rendered data. Success shows "Live on site": the action has already purged the storefront cache.
 */
export function useCatalogSave() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState<SaveStatus | null>(null);

  const run = (steps: readonly (() => Promise<ActionResult<unknown>>)[], note?: () => string | undefined) => {
    setStatus(null);
    startTransition(async () => {
      for (const step of steps) {
        const result = await step();
        if (!result.ok) {
          setStatus({ kind: "error", message: result.error.message, fieldErrors: result.error.fieldErrors ?? {} });
          router.refresh();
          return;
        }
      }
      const extra = note?.();
      setStatus(extra ? { kind: "live", note: extra } : { kind: "live" });
      router.refresh();
    });
  };

  return { pending, status, run, clear: () => setStatus(null) };
}

/** The first message for a field, from the last failed save. */
export function errorFor(status: SaveStatus | null, field: string): string | undefined {
  return status?.kind === "error" ? status.fieldErrors[field]?.[0] : undefined;
}

/** "Live on site" toast after a save, or the error summary (announced to screen readers). */
export function SaveToast({ status }: { status: SaveStatus | null }) {
  if (!status) return <span role="status" className="sr-only" />;
  if (status.kind === "error") {
    return <span role="alert" className="flex items-center gap-1.5 text-sm text-red-700"><AlertCircle size={16} /> {status.message}</span>;
  }
  return (
    <span role="status" className="flex items-center gap-1.5 text-sm text-sage-deep">
      <CheckCircle2 size={16} /> Live on site{status.note ? ` · ${status.note}` : ""}
    </span>
  );
}

/** Rupees typed by staff → integer cents for the server (which re-validates the range). */
export const toCents = (rupees: number): number => Math.round(rupees * 100);
export const toRupees = (cents: number): number => cents / 100;
