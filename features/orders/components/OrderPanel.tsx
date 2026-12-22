"use client";
import { useEffect, useState } from "react";
import type { CancelResultDto, StaffOrderDto, StageChangeDto } from "@/shared/schemas/orders";
import type { OrderActionSet } from "../order-actions";
import { BankSlips } from "./BankSlips";
import { OrderDetails, ShipTo } from "./OrderDetails";
import { OrderTimeline } from "./OrderTimeline";
import { PaymentActions, type PaymentActionSet } from "./PaymentActions";
import { StageActions, type SendProofSlot } from "./StageActions";

export interface OrderPanelProps {
  readonly orderId: string;
  /** Changes when the board refreshes, so the panel reloads too. */
  readonly version: number;
  readonly actions: OrderActionSet;
  readonly paymentActions?: PaymentActionSet | undefined;
  readonly sendProof?: SendProofSlot | undefined;
  /** More about the order under the timeline (the proofs feature's version history). */
  readonly orderExtras?: ((order: StaffOrderDto) => React.ReactNode) | undefined;
  readonly onMoved: (change: StageChangeDto | CancelResultDto) => void;
  readonly onConflict: () => void;
}

type Load = { readonly state: "loading" } | { readonly state: "error"; readonly message: string } | { readonly state: "ready"; readonly order: StaffOrderDto };

/** One order opened on the board: loaded from the server each time it opens or the board refreshes. */
export function OrderPanel({ orderId, version, actions, paymentActions, sendProof, orderExtras, onMoved, onConflict }: OrderPanelProps) {
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let live = true;
    void actions.get({ orderId }).then((result) => {
      if (!live) return;
      setLoad(result.ok ? { state: "ready", order: result.data } : { state: "error", message: result.error.message });
    });
    return () => { live = false; };
  }, [actions, orderId, version, reload]);

  if (load.state === "loading") return <p role="status" className="p-5 text-sm text-neutral-600">Loading order…</p>;
  if (load.state === "error") return <p role="alert" className="p-5 text-sm text-blush-deep">{load.message}</p>;
  const { order } = load;
  return (
    <div className="grid gap-6 border-t p-4 sm:p-5 lg:grid-cols-[1.5fr_1fr_240px]">
      <div className="space-y-5">
        <OrderDetails order={order} actions={actions} onConflict={onConflict} />
        {orderExtras?.(order)}
        <OrderTimeline key={order.timeline.length} orderId={order.id} entries={order.timeline} actions={actions} onConflict={onConflict} />
      </div>
      <ShipTo order={order} />
      <div className="flex flex-col gap-3">
        <StageActions order={order} actions={actions} onMoved={onMoved} onUpdated={() => setReload((n) => n + 1)} onConflict={onConflict} {...(sendProof ? { sendProof } : {})} />
        {order.bankSlips && <BankSlips orderNumber={order.number} slips={order.bankSlips} actions={actions} onConflict={onConflict} />}
        {paymentActions && <PaymentActions orderNumber={order.number} method={order.paymentMethod} actions={paymentActions} />}
      </div>
    </div>
  );
}
