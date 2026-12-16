"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { ActionResult } from "@/shared/action-result";
import type { CheckoutNext, OrderPaymentStatusDto } from "@/shared/schemas/checkout";
import { submitPayHereForm } from "./checkout-input";

export type RetryPayment = (input: { orderNumber: string }) => Promise<ActionResult<CheckoutNext>>;
export type FetchPaymentStatus = (orderNumber: string) => Promise<OrderPaymentStatusDto | null>;

export interface PaymentStatusProps {
  /** Validated on the server and owned by the signed-in customer; the URL is never read again. */
  orderNumber: string;
  initial: OrderPaymentStatusDto;
  retryPayment: RetryPayment;
  /** `cancelled`: the customer came back through PayHere's cancel link. */
  variant?: "return" | "cancelled";
  fetchStatus?: FetchPaymentStatus;
  intervalMs?: number;
  timeoutMs?: number;
}

type View = "waiting" | "paid" | "retry" | "timeout";

const RETRYABLE = new Set(["failed", "cancelled", "expired"]);
const PAID = new Set(["paid", "partially_refunded", "refunded"]);

function viewFor(status: OrderPaymentStatusDto): View {
  if (PAID.has(status.paymentStatus)) return "paid";
  if (RETRYABLE.has(status.paymentStatus) && status.stage !== "cancelled") return "retry";
  return "waiting";
}

/** The status route, scoped to the session's customer. null on any failure (the next poll tries again). */
export const fetchPaymentStatus: FetchPaymentStatus = async (orderNumber) => {
  try {
    const response = await fetch(`/api/account/orders/${encodeURIComponent(orderNumber)}/status`, { cache: "no-store", credentials: "same-origin" });
    if (!response.ok) return null;
    const body = (await response.json()) as { data?: OrderPaymentStatusDto };
    return body.data ?? null;
  } catch {
    return null;
  }
};

/** Polls until the result is known, then stops; gives up (timeout) after `timeoutMs` of polling. */
function usePaymentStatus(props: Required<Pick<PaymentStatusProps, "orderNumber" | "initial" | "fetchStatus" | "intervalMs" | "timeoutMs">>): View {
  const { orderNumber, initial, fetchStatus, intervalMs, timeoutMs } = props;
  const [state, setState] = useState<{ view: View; polls: number }>(() => ({ view: viewFor(initial), polls: 0 }));
  useEffect(() => {
    if (state.view !== "waiting") return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const status = await fetchStatus(orderNumber);
      if (cancelled) return;
      const polls = state.polls + 1;
      const next = status ? viewFor(status) : "waiting";
      setState({ view: next === "waiting" && polls * intervalMs >= timeoutMs ? "timeout" : next, polls });
    }, intervalMs);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [state, orderNumber, fetchStatus, intervalMs, timeoutMs]);
  return state.view;
}

/**
 * The PayHere return page (§9): shows only what the server reports. The return URL changes
 * nothing; the payment is confirmed by PayHere's notify, which this page waits for.
 */
export function PaymentStatus({ orderNumber, initial, retryPayment, variant = "return", fetchStatus = fetchPaymentStatus, intervalMs = 3000, timeoutMs = 60_000 }: PaymentStatusProps) {
  const view = usePaymentStatus({ orderNumber, initial, fetchStatus, intervalMs, timeoutMs });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const retry = useCallback(async () => {
    setBusy(true);
    setError(null);
    const result = await retryPayment({ orderNumber });
    if (result.ok && result.data.type === "payhere") return submitPayHereForm(result.data.url, result.data.fields);
    setBusy(false);
    setError(result.ok ? "Please refresh the page and try again." : result.error.message);
  }, [orderNumber, retryPayment]);

  return (
    <section className="mx-auto max-w-xl px-4 py-16 text-center">
      <p className="eyebrow">Order #{orderNumber}</p>
      <div aria-live="polite">
        {view === "waiting" && (
          <>
            <h1 className="mt-3 font-serif text-3xl italic">{variant === "cancelled" ? "Your payment wasn't completed" : "Confirming your payment…"}</h1>
            <p className="mt-4 text-sm text-neutral-700">
              {variant === "cancelled"
                ? "We're checking with PayHere. If you cancelled, you can pay again once PayHere confirms it here."
                : "We're waiting for PayHere to confirm your payment. This usually takes a few seconds."}
            </p>
          </>
        )}
        {view === "paid" && (
          <>
            <h1 className="mt-3 font-serif text-3xl italic">Payment received — thank you</h1>
            <p className="mt-4 text-sm text-neutral-700">A confirmation is on its way to your email. Nothing is printed until you approve your proof.</p>
          </>
        )}
        {view === "retry" && (
          <>
            <h1 className="mt-3 font-serif text-3xl italic">Your payment didn&apos;t go through</h1>
            <p className="mt-4 text-sm text-neutral-700">No money was taken. You can try again; your order and its total stay the same.</p>
            <button type="button" className="btn-primary mt-6" disabled={busy} onClick={() => void retry()}>{busy ? "Opening PayHere…" : "Try the payment again"}</button>
          </>
        )}
        {view === "timeout" && (
          <>
            <h1 className="mt-3 font-serif text-3xl italic">We&apos;re still waiting for PayHere</h1>
            <p className="mt-4 text-sm text-neutral-700">This is taking longer than usual. We&apos;ll email you as soon as your payment is confirmed; there&apos;s no need to pay again.</p>
          </>
        )}
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-blush-deep">{error}</p>}
      <Link href={`/account/orders/${orderNumber}`} className="btn-outline mt-8 inline-block">View your order</Link>
    </section>
  );
}
