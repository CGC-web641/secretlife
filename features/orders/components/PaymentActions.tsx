"use client";
import { useId, useState } from "react";
import { BadgeCheck, Banknote, RefreshCw, Undo2 } from "lucide-react";
import type { ActionResult } from "@/shared/action-result";
import type { PaymentStateDto, RefundInput, RefundResultDto, RetrievalResultDto, StaffOrderInput, VerifyBankPaymentInput } from "@/shared/schemas/payments";

/** The payment server actions (prompt 08). The server authorizes each one; buttons are a convenience. */
export interface PaymentActionSet {
  confirmCod(input: StaffOrderInput): Promise<ActionResult<PaymentStateDto>>;
  markCodCollected(input: StaffOrderInput): Promise<ActionResult<PaymentStateDto>>;
  verifyBankPayment(input: VerifyBankPaymentInput): Promise<ActionResult<PaymentStateDto>>;
  refund(input: RefundInput): Promise<ActionResult<RefundResultDto>>;
  retryRetrieval(input: StaffOrderInput): Promise<ActionResult<RetrievalResultDto>>;
}

export type PaymentMethodView = "card" | "cod" | "bank";

const RETRIEVAL_TEXT: Record<RetrievalResultDto["outcome"], string> = {
  match: "PayHere agrees with our records.",
  applied: "PayHere had a payment we'd missed; it's now recorded.",
  mismatch: "PayHere's record differs. The order is flagged for review.",
  not_found: "PayHere has no payment for this order yet.",
};

/** Rupees as typed ("1,250.50") → cents, or null. */
function toCents(value: string): number | null {
  const clean = value.replace(/,/g, "").trim();
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const [whole = "0", fraction = ""] = clean.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

/** Minimal payment buttons for an order card (prompt 09 builds the full order view around them). */
export function PaymentActions({ orderNumber, method, actions }: { orderNumber: string; method: PaymentMethodView; actions: PaymentActionSet }) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [bankRef, setBankRef] = useState("");
  const [refund, setRefund] = useState({ amount: "", reason: "" });

  const run = async <T,>(call: () => Promise<ActionResult<T>>, done: (data: T) => string) => {
    setBusy(true);
    setMessage(null);
    const result = await call();
    setBusy(false);
    setMessage(result.ok ? { text: done(result.data), error: false } : { text: result.error.message, error: true });
  };
  const stateText = (s: PaymentStateDto) => `Order #${s.orderNumber}: payment ${s.paymentStatus.replaceAll("_", " ")}, stage ${s.stage.replaceAll("_", " ")}.`;
  const refundCents = toCents(refund.amount);

  return (
    <div className="space-y-2 rounded-lg border p-3 text-sm">
      <p className="text-xs font-medium uppercase tracking-wider text-neutral-600">Payment</p>
      {method === "cod" && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="abtn-light" disabled={busy} onClick={() => void run(() => actions.confirmCod({ orderNumber }), stateText)}><BadgeCheck size={15} /> Confirm COD</button>
          <button type="button" className="abtn-light" disabled={busy} onClick={() => void run(() => actions.markCodCollected({ orderNumber }), stateText)}><Banknote size={15} /> Cash collected</button>
        </div>
      )}
      {method === "bank" && (
        <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); void run(() => actions.verifyBankPayment({ orderNumber, bankRef }), stateText); }}>
          <label className="flex-1 text-xs" htmlFor={`${id}-ref`}>Bank reference
            <input id={`${id}-ref`} className="input mt-1" value={bankRef} maxLength={64} required onChange={(e) => setBankRef(e.target.value)} />
          </label>
          <button type="submit" className="abtn-light" disabled={busy || bankRef.trim().length < 3}><BadgeCheck size={15} /> Verify transfer</button>
        </form>
      )}
      {method === "card" && (
        <>
          <button type="button" className="abtn-light" disabled={busy} onClick={() => void run(() => actions.retryRetrieval({ orderNumber }), (r) => RETRIEVAL_TEXT[r.outcome])}><RefreshCw size={15} /> Re-check with PayHere</button>
          <form className="space-y-2" onSubmit={(e) => {
            e.preventDefault();
            if (refundCents === null) return;
            void run(() => actions.refund({ orderNumber, amountCents: refundCents, reason: refund.reason }), (r) => `${stateText(r)} Refunded so far: Rs ${(r.refundedCents / 100).toFixed(2)}.`);
          }}>
            <label className="block text-xs" htmlFor={`${id}-amount`}>Refund amount (Rs)
              <input id={`${id}-amount`} className="input mt-1" inputMode="decimal" value={refund.amount} onChange={(e) => setRefund({ ...refund, amount: e.target.value })} />
            </label>
            <label className="block text-xs" htmlFor={`${id}-reason`}>Reason
              <input id={`${id}-reason`} className="input mt-1" maxLength={300} value={refund.reason} onChange={(e) => setRefund({ ...refund, reason: e.target.value })} />
            </label>
            <button type="submit" className="abtn-light" disabled={busy || refundCents === null || refund.reason.trim().length < 3}><Undo2 size={15} /> Refund</button>
          </form>
        </>
      )}
      <p aria-live="polite" role={message?.error ? "alert" : undefined} className={message?.error ? "text-blush-deep" : "text-neutral-700"}>{message?.text}</p>
    </div>
  );
}
