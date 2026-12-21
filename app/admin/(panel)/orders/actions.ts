"use server";
import { INVALIDATES_DASHBOARD, INVALIDATES_ORDER_STOCK } from "@/shared/schemas/dashboard";
import { performAction } from "@/server/http/next-admin";
import type { ActionResult } from "@/shared/action-result";
import {
  RefundInput,
  StaffOrderInput,
  VerifyBankPaymentInput,
  type PaymentStateDto,
  type RefundResultDto,
  type RetrievalResultDto,
} from "@/shared/schemas/payments";
import {
  CancelOrderInput,
  ExportOrdersInput,
  InternalNoteInput,
  ListOrdersInput,
  OrderIdInput,
  ProductionCheckInput,
  RecordApprovalInput,
  RecordChangesInput,
  ShipInput,
  type CancelResultDto,
  type OrderListDto,
  type OrdersExportDto,
  type OrderTimelineEntryDto,
  type PhotoDownloadDto,
  type ProductionStep,
  type StaffOrderDto,
  type StageChangeDto,
} from "@/shared/schemas/orders";
import { ProofListInput, SendProofInput, type ProofSentDto, type StaffProofDto } from "@/shared/schemas/proofs";
import { DownloadUrlInput, type DownloadUrlDto } from "@/shared/schemas/uploads";

// Order media for staff (prompt 06). The service allows designers and owners, signs a 10-minute
// link named like `SL2052_item1_photo1.jpg` and audits `media.downloaded`.

/** A short-lived link to a customer's photo, slip or proof (or its thumbnail). */
export async function getMediaDownloadUrlAction(input: unknown): Promise<ActionResult<DownloadUrlDto>> {
  return performAction({
    name: "uploads.download_url", schema: DownloadUrlInput, auth: "staff",
    handler: ({ container, rc }, data) => container.uploads.access.getDownloadUrl(rc, data),
  }, input);
}

// Payment actions (prompt 08). The payments module authorizes each one: the PayHere re-check is
// for designers and owners; bank verification and refunds for the owner only.

/** The bank transfer is in the account → paid, stage new. Owner only. */
export async function verifyBankPaymentAction(input: unknown): Promise<ActionResult<PaymentStateDto>> {
  return performAction({
    name: "payments.verify_bank", invalidates: INVALIDATES_ORDER_STOCK, notifies: true, schema: VerifyBankPaymentInput, auth: "staff",
    handler: ({ container, rc }, data) => container.payments.offline.verifyBankPayment(rc, data),
  }, input);
}

/** Refunds part or all of a card payment through PayHere. Owner only. */
export async function refundAction(input: unknown): Promise<ActionResult<RefundResultDto>> {
  return performAction({
    name: "payments.refund", invalidates: INVALIDATES_DASHBOARD, notifies: true, schema: RefundInput, auth: "staff",
    handler: ({ container, rc }, data) => container.payments.refunds.refund(rc, data),
  }, input);
}

/** Re-checks the latest card payment with PayHere's Retrieval API. */
export async function retryRetrievalAction(input: unknown): Promise<ActionResult<RetrievalResultDto>> {
  return performAction({
    name: "payments.retry_retrieval", invalidates: INVALIDATES_DASHBOARD, schema: StaffOrderInput, auth: "staff",
    handler: ({ container, rc }, data) => container.payments.retrieval.recheckOrder(rc, data),
  }, input);
}

// Order workflow (prompt 09). Each action checks for a staff session; the orders services check
// the role (cancel and export are owner only) and the transition table.

/** One stage's orders for the board, with tab counts. */
export async function listOrdersAction(input: unknown): Promise<ActionResult<OrderListDto>> {
  return performAction({ name: "orders.list", schema: ListOrdersInput, auth: "staff", handler: ({ container, rc }, data) => container.orders.query.list(rc, data) }, input);
}

/** Everything about one order (masked for designers outside the studio stages). */
export async function getOrderAction(input: unknown): Promise<ActionResult<StaffOrderDto>> {
  return performAction({ name: "orders.get", schema: OrderIdInput, auth: "staff", handler: ({ container, rc }, data) => container.orders.query.get(rc, data) }, input);
}

/** new → designing. */
export async function startDesignAction(input: unknown): Promise<ActionResult<StageChangeDto>> {
  return performAction({ name: "orders.start_design", invalidates: INVALIDATES_DASHBOARD, schema: OrderIdInput, auth: "staff", handler: ({ container, rc }, data) => container.orders.workflow.startDesign(rc, data) }, input);
}

/** proof_sent → designing, with what the customer asked for (e.g. on WhatsApp). */
export async function recordChangesAction(input: unknown): Promise<ActionResult<StageChangeDto>> {
  return performAction({ name: "orders.record_changes", invalidates: INVALIDATES_DASHBOARD, schema: RecordChangesInput, auth: "staff", handler: ({ container, rc }, data) => container.orders.workflow.recordChangesRequested(rc, data) }, input);
}

/** proof_sent → production, with how the customer approved. */
export async function recordApprovalAction(input: unknown): Promise<ActionResult<StageChangeDto>> {
  return performAction({ name: "orders.record_approval", invalidates: INVALIDATES_DASHBOARD, schema: RecordApprovalInput, auth: "staff", handler: ({ container, rc }, data) => container.orders.workflow.recordApprovalReceived(rc, data) }, input);
}

/** Ticks or unticks one production step. */
export async function toggleProductionCheckAction(input: unknown): Promise<ActionResult<{ readonly orderId: string; readonly step: ProductionStep; readonly done: boolean }>> {
  return performAction({ name: "orders.toggle_check", schema: ProductionCheckInput, auth: "staff", handler: ({ container, rc }, data) => container.orders.workflow.toggleProductionCheck(rc, data) }, input);
}

/** The order is done: → ready_to_ship, and the customer is emailed. */
export async function markOrderReadyAction(input: unknown): Promise<ActionResult<StageChangeDto>> {
  return performAction({ name: "orders.mark_ready", invalidates: INVALIDATES_DASHBOARD, notifies: true, schema: OrderIdInput, auth: "staff", handler: ({ container, rc }, data) => container.orders.shipping.markReady(rc, data) }, input);
}

/** ready_to_ship or production → shipped, with the courier and tracking number. */
export async function shipOrderAction(input: unknown): Promise<ActionResult<StageChangeDto>> {
  return performAction({ name: "orders.ship", invalidates: INVALIDATES_DASHBOARD, notifies: true, schema: ShipInput, auth: "staff", handler: ({ container, rc }, data) => container.orders.shipping.ship(rc, data) }, input);
}

/** Cancels an order that hasn't shipped. Owner only. */
export async function cancelOrderAction(input: unknown): Promise<ActionResult<CancelResultDto>> {
  return performAction({ name: "orders.cancel", invalidates: INVALIDATES_ORDER_STOCK, notifies: true, schema: CancelOrderInput, auth: "staff", handler: ({ container, rc }, data) => container.orders.workflow.cancel(rc, data) }, input);
}

/** An internal note on the order's timeline (never shown to the customer). */
export async function addOrderNoteAction(input: unknown): Promise<ActionResult<OrderTimelineEntryDto>> {
  return performAction({ name: "orders.add_note", schema: InternalNoteInput, auth: "staff", handler: ({ container, rc }, data) => container.orders.workflow.addInternalNote(rc, data) }, input);
}

/** Signed links to every customer photo of an order, for "Download all". */
export async function orderPhotosAction(input: unknown): Promise<ActionResult<PhotoDownloadDto>> {
  return performAction({ name: "orders.photo_zip", schema: OrderIdInput, auth: "staff", handler: ({ container, rc }, data) => container.orders.export.photoZip(rc, data) }, input);
}

/** Orders placed in a date range as CSV. Owner only. */
export async function exportOrdersAction(input: unknown): Promise<ActionResult<OrdersExportDto>> {
  return performAction({ name: "orders.export_csv", schema: ExportOrdersInput, auth: "staff", handler: ({ container, rc }, data) => container.orders.export.exportCsv(rc, data) }, input);
}

// Proofs (prompt 10). The proofs module authorizes each one (designer or owner).

/** Sends a new proof version for an order in design; returns the WhatsApp link for that channel. */
export async function sendProofAction(input: unknown): Promise<ActionResult<ProofSentDto>> {
  return performAction({ name: "proofs.send", invalidates: INVALIDATES_DASHBOARD, notifies: true, schema: SendProofInput, auth: "staff", handler: ({ container, rc }, data) => container.proofs.sending.send(rc, data) }, input);
}

/** Every proof version of an order. */
export async function listProofsAction(input: unknown): Promise<ActionResult<StaffProofDto[]>> {
  return performAction({ name: "proofs.list", schema: ProofListInput, auth: "staff", handler: ({ container, rc }, data) => container.proofs.sending.listForOrder(rc, data) }, input);
}
