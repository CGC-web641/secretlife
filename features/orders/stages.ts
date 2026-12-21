import type { OrderStage, ProductionStep } from "@/shared/schemas/orders";

// Labels for the staff board and the overview, for every stage of the state machine.

export interface StageMeta {
  readonly id: OrderStage;
  readonly label: string;
  readonly short: string;
  readonly hint: string;
}

/** Board tab order: the studio pipeline first, then the side stages. */
export const STAGES: readonly StageMeta[] = [
  { id: "new", label: "New · Photos received", short: "New", hint: "Payment confirmed and photos uploaded. Ready to design." },
  { id: "designing", label: "In design", short: "Designing", hint: "A designer is working on the photos." },
  { id: "proof_sent", label: "Awaiting approval", short: "Proof sent", hint: "A proof is with the customer." },
  { id: "production", label: "Printing & framing", short: "Production", hint: "Approved. Printing, framing and packing." },
  { id: "ready_to_ship", label: "Ready to ship", short: "Ready", hint: "Done. The customer was told the courier gets it within 2–3 days." },
  { id: "shipped", label: "Shipped", short: "Shipped", hint: "Handed over to the courier." },
  { id: "awaiting_payment", label: "Awaiting payment", short: "Unpaid", hint: "Placed but not paid yet (card in progress or bank transfer to verify)." },
  { id: "cancelled", label: "Cancelled", short: "Cancelled", hint: "Cancelled orders. Their photos are deleted after 7 days." },
];

/** The six stages the overview pipeline shows. */
export const PIPELINE_STAGES: readonly OrderStage[] = ["new", "designing", "proof_sent", "production", "ready_to_ship", "shipped"];

export const isOrderStage = (value: string | undefined): value is OrderStage => STAGES.some((s) => s.id === value);

export function stageMeta(stage: OrderStage): StageMeta {
  return STAGES.find((s) => s.id === stage) ?? { id: stage, label: stage, short: stage, hint: "" };
}

export const STEP_LABELS: Readonly<Record<ProductionStep, string>> = {
  printed: "Printed",
  framed: "Framed",
  quality_checked: "Quality checked",
  packed: "Packed",
};

const EVENT_LABELS: Readonly<Record<string, string>> = {
  "order.created": "Order placed",
  "order.design_started": "Design started",
  "proof.sent": "Proof sent",
  "proof.changes_recorded": "Changes requested",
  "proof.approval_recorded": "Approval recorded",
  "proof.approved": "Customer approved the proof",
  "proof.changes_requested": "Customer asked for changes",
  "order.production_check": "Production checklist updated",
  "order.ready_to_ship": "Ready to ship",
  "order.stock_returned": "Not paid in time: wall art back in stock",
  "order.shipped": "Shipped",
  "order.cancelled": "Cancelled",
  "payment.succeeded": "Payment received",
  "payment.slip_submitted": "Bank slip received",
  "payment.bank_verified": "Bank transfer verified",
  "payment.refunded": "Refunded",
  note: "Internal note",
};

/** A readable name for an order event type. */
export function eventLabel(type: string): string {
  return EVENT_LABELS[type] ?? type.replaceAll(/[._]/g, " ");
}
