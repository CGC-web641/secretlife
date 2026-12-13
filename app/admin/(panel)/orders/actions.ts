"use server";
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
import { DownloadUrlInput, type DownloadUrlDto } from "@/shared/schemas/uploads";

// Order media for staff (prompt 06). The service allows designers and owners, signs a 10-minute
// link named like `SL2052_item1_photo1.jpg` and audits `media.downloaded`.
// TODO(prompt-09): the orders board still uses mock data; wire its download buttons to this.

/** A short-lived link to a customer's photo, slip or proof (or its thumbnail). */
export async function getMediaDownloadUrlAction(input: unknown): Promise<ActionResult<DownloadUrlDto>> {
  return performAction({
    name: "uploads.download_url", schema: DownloadUrlInput, auth: "staff",
    handler: ({ container, rc }, data) => container.uploads.access.getDownloadUrl(rc, data),
  }, input);
}

// Payment actions (prompt 08). The payments module authorizes each one: COD confirmation and the
// PayHere re-check are for designers and owners; COD collected, bank verification and refunds
// for the owner only.

/** COD confirmed by phone: stage awaiting_payment → new. */
export async function confirmCodAction(input: unknown): Promise<ActionResult<PaymentStateDto>> {
  return performAction({
    name: "payments.confirm_cod", schema: StaffOrderInput, auth: "staff",
    handler: ({ container, rc }, data) => container.payments.offline.confirmCod(rc, data),
  }, input);
}

/** The courier collected the cash for a shipped COD order → paid. Owner only. */
export async function markCodCollectedAction(input: unknown): Promise<ActionResult<PaymentStateDto>> {
  return performAction({
    name: "payments.cod_collected", schema: StaffOrderInput, auth: "staff",
    handler: ({ container, rc }, data) => container.payments.offline.markCodCollected(rc, data),
  }, input);
}

/** The bank transfer is in the account → paid, stage new. Owner only. */
export async function verifyBankPaymentAction(input: unknown): Promise<ActionResult<PaymentStateDto>> {
  return performAction({
    name: "payments.verify_bank", schema: VerifyBankPaymentInput, auth: "staff",
    handler: ({ container, rc }, data) => container.payments.offline.verifyBankPayment(rc, data),
  }, input);
}

/** Refunds part or all of a card payment through PayHere. Owner only. */
export async function refundAction(input: unknown): Promise<ActionResult<RefundResultDto>> {
  return performAction({
    name: "payments.refund", schema: RefundInput, auth: "staff",
    handler: ({ container, rc }, data) => container.payments.refunds.refund(rc, data),
  }, input);
}

/** Re-checks the latest card payment with PayHere's Retrieval API. */
export async function retryRetrievalAction(input: unknown): Promise<ActionResult<RetrievalResultDto>> {
  return performAction({
    name: "payments.retry_retrieval", schema: StaffOrderInput, auth: "staff",
    handler: ({ container, rc }, data) => container.payments.retrieval.recheckOrder(rc, data),
  }, input);
}
