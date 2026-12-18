"use client";
import { useActionState, useEffect, useState } from "react";
import { FormAlert, type FormAction } from "@/components/ui/form-parts";
import { TurnstileWidget } from "@/components/ui/TurnstileWidget";
import type { HumanCheckConfig } from "@/shared/human-check";

type ResendResult = { resendAvailableAt: string };

const secondsUntil = (iso: string, now: number): number => Math.max(0, Math.ceil((Date.parse(iso) - now) / 1000));

/** Counts down to `availableAt` once a second; 0 when it has passed. */
export function useCountdown(availableAt: string): number {
  const [now, setNow] = useState(() => Date.now());
  const left = secondsUntil(availableAt, now);
  useEffect(() => {
    if (left <= 0) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [left]);
  return left;
}

/**
 * "Send a new code" with the 60-second countdown. The server enforces the cooldown; this only
 * saves a pointless request. The countdown is announced politely, not every second.
 */
export function ResendCode({ action, initialAvailableAt, humanCheck }: { action: FormAction<ResendResult>; initialAvailableAt: string; humanCheck?: HumanCheckConfig | null }) {
  const [state, formAction, pending] = useActionState(action, null);
  const availableAt = state?.ok ? state.data.resendAvailableAt : initialAvailableAt;
  const left = useCountdown(availableAt);
  return (
    <form action={formAction} className="space-y-2 text-center text-sm">
      {state && !state.ok && <FormAlert state={state} />}
      {state?.ok && <p role="status">We&apos;ve sent a new code.</p>}
      <TurnstileWidget config={humanCheck} resetKey={state} />
      <button type="submit" disabled={pending || left > 0} aria-disabled={pending || left > 0}
        className="min-h-10 underline underline-offset-4 disabled:cursor-not-allowed disabled:no-underline disabled:text-neutral-600">
        {left > 0 ? `Send a new code in ${left}s` : "Send a new code"}
      </button>
    </form>
  );
}
