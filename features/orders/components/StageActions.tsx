"use client";
import { useState } from "react";
import { Ban, CheckCircle2, PackageCheck, RotateCcw, Send, Truck, Wand2 } from "lucide-react";
import { formatDateTime } from "@/lib/format";
import { PRODUCTION_STEPS, type CancelResultDto, type ProductionStep, type StaffOrderDto, type StageChangeDto } from "@/shared/schemas/orders";
import type { OrderActionSet } from "../order-actions";
import { STEP_LABELS } from "../stages";
import { NoteModal, ReadyModal, ShipModal } from "./OrderModals";
import { useOrderAction } from "./useOrderAction";

type Dialog = "changes" | "approval" | "ready" | "ship" | "cancel" | null;

/** Renders the "send proof" control for an order in design; it calls `onSent` once the proof is out. */
export type SendProofSlot = (order: StaffOrderDto, onSent: (change: StageChangeDto) => void) => React.ReactNode;

export interface StageActionsProps {
  readonly order: StaffOrderDto;
  readonly actions: OrderActionSet;
  /** The order moved: the board shows where it went and reloads. */
  readonly onMoved: (change: StageChangeDto | CancelResultDto) => void;
  /** Something changed on this order without moving it (checklist): reload the panel. */
  readonly onUpdated: () => void;
  readonly onConflict: () => void;
  /** The proof uploader (proofs feature); without it the designing stage only explains the step. */
  readonly sendProof?: SendProofSlot;
}

/** The buttons for an order's next steps. Only stages in `allowedNextStages` get a button. */
export function StageActions({ order, actions, onMoved, onUpdated, onConflict, sendProof }: StageActionsProps) {
  const runner = useOrderAction(onConflict);
  const [dialog, setDialog] = useState<Dialog>(null);
  const can = (stage: StaffOrderDto["stage"]) => order.allowedNextStages.includes(stage);
  const open = (next: Dialog) => { runner.clear(); setDialog(next); };
  const moved = (change: StageChangeDto | CancelResultDto) => { setDialog(null); onMoved(change); };
  const orderId = order.id;

  return (
    <div className="flex flex-col gap-2">
      {order.stage === "new" && can("designing") && (
        <button type="button" className="abtn-dark justify-center" disabled={runner.busy} onClick={() => void runner.run(() => actions.startDesign({ orderId }), moved)}>
          <Wand2 size={16} /> Start design
        </button>
      )}
      {order.stage === "designing" && can("proof_sent") && (sendProof?.(order, moved) ?? <p className="flex gap-2 rounded-lg border p-3 text-xs text-neutral-700"><Send size={14} className="shrink-0" /> Send the proof when the design is ready.</p>)}
      {order.stage === "proof_sent" && can("production") && <button type="button" className="abtn-dark justify-center" onClick={() => open("approval")}><CheckCircle2 size={16} /> Customer approved</button>}
      {order.stage === "proof_sent" && can("designing") && <button type="button" className="abtn-light justify-center" onClick={() => open("changes")}><RotateCcw size={16} /> Changes requested</button>}
      {order.stage === "production" && <ProductionChecklist order={order} actions={actions} onUpdated={onUpdated} onConflict={onConflict} onReady={can("ready_to_ship") ? () => open("ready") : null} onShip={can("shipped") ? () => open("ship") : null} />}
      {order.stage !== "production" && can("ready_to_ship") && <ReadyButton onClick={() => open("ready")} />}
      {order.stage === "ready_to_ship" && can("shipped") && <button type="button" className="abtn-dark justify-center" onClick={() => open("ship")}><Truck size={16} /> Mark as shipped</button>}
      {order.shipment && <ShipmentBox shipment={order.shipment} />}
      {order.stage === "cancelled" && order.cancelledReason && <p className="rounded-lg bg-neutral-50 p-3 text-sm"><b>Cancelled:</b> {order.cancelledReason}</p>}
      {can("cancelled") && <button type="button" className="abtn-light justify-center text-blush-deep" onClick={() => open("cancel")}><Ban size={16} /> Cancel order</button>}
      {runner.error && !dialog && <p role="alert" className="text-sm text-blush-deep">{runner.error}</p>}

      {dialog === "changes" && (
        <NoteModal title={`Changes requested · #${order.number}`} label="What does the customer want changed?" placeholder="e.g. Make the names bigger and use a warmer tone"
          submitLabel="Send back to design" minLength={10} maxLength={1000} runner={runner} onClose={() => setDialog(null)}
          onSubmit={(note) => void runner.run(() => actions.recordChanges({ orderId, note }), moved)} />
      )}
      {dialog === "approval" && (
        <NoteModal title={`Approval received · #${order.number}`} label="How did the customer approve?" placeholder={'e.g. Replied "Approved" on WhatsApp at 3:10 pm'}
          submitLabel="Start production" minLength={5} maxLength={1000} runner={runner} onClose={() => setDialog(null)}
          onSubmit={(evidenceNote) => void runner.run(() => actions.recordApproval({ orderId, evidenceNote }), moved)} />
      )}
      {dialog === "cancel" && (
        <NoteModal title={`Cancel order #${order.number}`} label="Reason" placeholder="e.g. Customer asked to cancel by phone" submitLabel="Cancel order"
          minLength={3} maxLength={300} runner={runner} onClose={() => setDialog(null)}
          intro={<>This can&apos;t be undone. The customer&apos;s photos are deleted after 7 days.{order.paymentStatus === "paid" ? " The order is paid: refund it from the payment panel." : ""}</>}
          onSubmit={(reason) => void runner.run(() => actions.cancel({ orderId, reason }), moved)} />
      )}
      {dialog === "ready" && <ReadyModal orderNumber={order.number} runner={runner} onClose={() => setDialog(null)} onConfirm={() => void runner.run(() => actions.markReady({ orderId }), moved)} />}
      {dialog === "ship" && (
        <ShipModal order={order} runner={runner} onClose={() => setDialog(null)}
          onShip={(input) => void runner.run(() => actions.ship({ orderId, ...input }), moved)} />
      )}
    </div>
  );
}

interface ChecklistProps {
  readonly order: StaffOrderDto;
  readonly actions: OrderActionSet;
  readonly onUpdated: () => void;
  readonly onConflict: () => void;
  readonly onReady: (() => void) | null;
  readonly onShip: (() => void) | null;
}

function ReadyButton({ onClick, disabled = false }: { onClick: () => void; disabled?: boolean }) {
  return <button type="button" onClick={onClick} disabled={disabled} className="abtn-dark justify-center"><PackageCheck size={16} /> Ready to ship</button>;
}

/** The four production steps, saved as they're ticked. Ready and shipped stay disabled until all are done. */
function ProductionChecklist({ order, actions, onUpdated, onConflict, onReady, onShip }: ChecklistProps) {
  const runner = useOrderAction(onConflict);
  const [done, setDone] = useState<ReadonlySet<ProductionStep>>(() => new Set(order.productionChecks.filter((c) => c.done).map((c) => c.step)));
  const toggle = (step: ProductionStep, value: boolean) => void runner.run(() => actions.toggleCheck({ orderId: order.id, step, done: value }), (r) => {
    setDone((current) => { const next = new Set(current); if (r.done) next.add(r.step); else next.delete(r.step); return next; });
    onUpdated();
  });
  const remaining = PRODUCTION_STEPS.length - done.size;
  return (
    <>
      <fieldset className="rounded-lg border p-3">
        <legend className="px-1 text-xs font-medium uppercase tracking-wider text-neutral-600">Production checklist</legend>
        {PRODUCTION_STEPS.map((step) => (
          <label key={step} className="flex min-h-10 items-center gap-2 text-sm">
            <input className="h-4 w-4 accent-ink" type="checkbox" checked={done.has(step)} disabled={runner.busy} onChange={(e) => toggle(step, e.target.checked)} />
            {STEP_LABELS[step]}
          </label>
        ))}
      </fieldset>
      {runner.error && <p role="alert" className="text-sm text-blush-deep">{runner.error}</p>}
      {onReady && <ReadyButton onClick={onReady} disabled={remaining > 0} />}
      {onShip && <button type="button" onClick={onShip} disabled={remaining > 0} className="abtn-light justify-center"><Truck size={16} /> Mark as shipped</button>}
      {remaining > 0 && <p className="text-xs text-neutral-600">Tick every step to finish the order ({done.size}/{PRODUCTION_STEPS.length} done).</p>}
    </>
  );
}

function ShipmentBox({ shipment }: { shipment: NonNullable<StaffOrderDto["shipment"]> }) {
  return (
    <div className="rounded-lg bg-sage-soft p-4 text-sm">
      <p className="text-xs font-medium uppercase tracking-wider text-sage-deep">Shipment</p>
      <p className="mt-2"><span className="text-neutral-600">Courier:</span> {shipment.courier}</p>
      <p><span className="text-neutral-600">Tracking:</span> <span className="font-mono">{shipment.tracking}</span></p>
      <p><span className="text-neutral-600">Shipped:</span> {formatDateTime(shipment.shippedAt)}</p>
    </div>
  );
}
