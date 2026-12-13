import { z } from "zod";

// Payments (prompt 08): customer retry and bank slip, staff COD/bank/refund actions. Strict.

const orderNumber = z.string().trim().regex(/^SL[0-9]{1,10}$/, "That isn't an order number.");

export const OrderNumberField = orderNumber;

/** Customer: pay again by card after a failed, cancelled or expired attempt. */
export const RetryPaymentInput = z.strictObject({ orderNumber });
export type RetryPaymentInput = z.input<typeof RetryPaymentInput>;

/** Customer: the verified slip upload for a bank-transfer order. */
export const SubmitBankSlipInput = z.strictObject({ orderNumber, uploadId: z.uuid("Upload your slip first.") });
export type SubmitBankSlipInput = z.input<typeof SubmitBankSlipInput>;

/** Staff: an action on one order (COD confirm, COD collected, retrieval re-check). */
export const StaffOrderInput = z.strictObject({ orderNumber });
export type StaffOrderInput = z.input<typeof StaffOrderInput>;

export const VerifyBankPaymentInput = z.strictObject({
  orderNumber,
  bankRef: z.string().trim().min(3, "Enter the bank reference.").max(64, "Use 64 characters or fewer."),
});
export type VerifyBankPaymentInput = z.input<typeof VerifyBankPaymentInput>;

export const RefundInput = z.strictObject({
  orderNumber,
  amountCents: z.number().int("Enter a whole number of cents.").positive("Enter an amount above zero.").max(100_000_000),
  reason: z.string().trim().min(3, "Say why you're refunding.").max(300, "Use 300 characters or fewer."),
});
export type RefundInput = z.input<typeof RefundInput>;

/** An order's payment state after a staff action. */
export interface PaymentStateDto {
  readonly orderNumber: string;
  readonly paymentStatus: string;
  readonly stage: string;
}

export interface RefundResultDto extends PaymentStateDto {
  readonly refundedCents: number;
}

/** Outcome of re-checking a card payment with PayHere's Retrieval API. */
export interface RetrievalResultDto {
  readonly outcome: "match" | "applied" | "mismatch" | "not_found";
}
