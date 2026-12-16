"use client";
import { useState } from "react";
import type { ActionResult, FieldErrors } from "@/shared/action-result";

export interface OrderActionRunner {
  readonly busy: boolean;
  readonly error: string | null;
  readonly fieldErrors: FieldErrors;
  /** Runs one server action; a 409 goes to `onConflict` instead of the inline error. */
  run<T>(call: () => Promise<ActionResult<T>>, onOk: (data: T) => void): Promise<void>;
  clear(): void;
}

/** Busy and error state for the board's server-action buttons and forms. */
export function useOrderAction(onConflict: () => void): OrderActionRunner {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  async function run<T>(call: () => Promise<ActionResult<T>>, onOk: (data: T) => void): Promise<void> {
    setBusy(true);
    setError(null);
    setFieldErrors({});
    const result = await call();
    setBusy(false);
    if (result.ok) return onOk(result.data);
    if (result.error.code === "CONFLICT") return onConflict();
    setError(result.error.message);
    setFieldErrors(result.error.fieldErrors ?? {});
  }

  return { busy, error, fieldErrors, run, clear: () => { setError(null); setFieldErrors({}); } };
}
