import "server-only";
import { z } from "zod";
import type { Clock } from "@/server/adapters/clock";
import type { PayHereClient, PayHerePaymentRecord, PayHerePaymentStatus, PayHereRefundRequest } from "@/server/adapters/payhere/types";
import { InternalError, PaymentError } from "@/server/lib/errors";

export const PAYHERE_API_BASE = { sandbox: "https://sandbox.payhere.lk", live: "https://www.payhere.lk" } as const;

export interface PayHereApiConfig {
  readonly mode: keyof typeof PAYHERE_API_BASE;
  readonly appId: string;
  readonly appSecret: string;
}

const TokenSchema = z.object({ access_token: z.string().min(1), expires_in: z.number().int().positive() });

// TODO(payhere-docs): the docs' sample shows `payment_id` as a number and `amount` as a number;
// both are accepted here. Confirm against a real sandbox response.
const RetrievalSchema = z.object({
  status: z.number().int(),
  data: z
    .array(z.object({
      payment_id: z.union([z.string(), z.number()]),
      order_id: z.string(),
      status: z.string(),
      currency: z.string(),
      amount: z.union([z.number(), z.string()]),
    }))
    .nullable()
    .optional(),
});

const RefundSchema = z.object({ status: z.number().int(), data: z.union([z.string(), z.number()]).nullable().optional() });

/** Retrieval API `data[].status` values (RECEIVED, CHARGEBACKED, REFUND REQUESTED/PROCESSING, REFUNDED). */
function mapStatus(status: string): PayHerePaymentStatus {
  if (status === "RECEIVED") return "success";
  if (status === "CHARGEBACKED") return "chargedback";
  if (status.startsWith("REFUND")) return "refunded";
  return "pending";
}

/** A decimal rupee amount (number or string) as integer cents. */
function toCents(amount: number | string): number {
  const cents = Math.round(Number(amount) * 100);
  if (!Number.isSafeInteger(cents) || cents < 0) throw new InternalError("PayHere returned an invalid amount");
  return cents;
}

/**
 * PayHere Merchant API over plain fetch (runs on Workers). OAuth client-credentials token
 * (`POST /merchant/v1/oauth/token`, Basic base64(appId:appSecret)), cached until shortly before
 * it expires. Live use needs the Worker's egress IP allow-listed by PayHere.
 */
export class HttpPayHereClient implements PayHereClient {
  private token: { readonly value: string; readonly expiresAt: number } | null = null;

  constructor(
    private readonly config: PayHereApiConfig,
    private readonly clock: Clock,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async retrievePayments(orderId: string): Promise<readonly PayHerePaymentRecord[]> {
    const url = `${this.base()}/merchant/v1/payment/search?order_id=${encodeURIComponent(orderId)}`;
    const body = RetrievalSchema.safeParse(await this.call(url, { method: "GET" }));
    if (!body.success) throw new InternalError("PayHere returned an unexpected retrieval response");
    if (body.data.status === -1) return []; // "No payments found"
    if (body.data.status === -2) throw new InternalError("PayHere rejected the retrieval request");
    return (body.data.data ?? []).map((p) => ({
      paymentId: String(p.payment_id), orderId: p.order_id, status: mapStatus(p.status), amountCents: toCents(p.amount), currency: p.currency,
    }));
  }

  async refund(request: PayHereRefundRequest): Promise<{ readonly reference: string }> {
    // TODO(payhere-docs): the docs' partial-refund sample sends `amount` as a string; confirm in the sandbox.
    const payload = { payment_id: request.paymentId, description: request.description, ...(request.amount ? { amount: request.amount } : {}) };
    const body = RefundSchema.safeParse(await this.call(`${this.base()}/merchant/v1/payment/refund`, { method: "POST", body: JSON.stringify(payload) }));
    if (!body.success) throw new InternalError("PayHere returned an unexpected refund response");
    if (body.data.status !== 1) throw new PaymentError("PayHere couldn't process the refund.");
    return { reference: String(body.data.data ?? "") };
  }

  private base(): string {
    return PAYHERE_API_BASE[this.config.mode];
  }

  private async call(url: string, init: { readonly method: "GET" | "POST"; readonly body?: string }): Promise<unknown> {
    const headers = { Authorization: `Bearer ${await this.accessToken()}`, "Content-Type": "application/json" };
    const response = await this.fetchFn(url, { ...init, headers });
    if (!response.ok) throw new InternalError(`PayHere responded with HTTP ${response.status}`);
    return response.json();
  }

  private async accessToken(): Promise<string> {
    const now = this.clock.now().getTime();
    if (this.token && this.token.expiresAt > now) return this.token.value;
    const response = await this.fetchFn(`${this.base()}/merchant/v1/oauth/token`, {
      method: "POST",
      headers: { Authorization: `Basic ${btoa(`${this.config.appId}:${this.config.appSecret}`)}`, "Content-Type": "application/x-www-form-urlencoded" },
      body: "grant_type=client_credentials",
    });
    if (!response.ok) throw new InternalError(`PayHere token request failed with HTTP ${response.status}`);
    const parsed = TokenSchema.safeParse(await response.json());
    if (!parsed.success) throw new InternalError("PayHere returned an unexpected token response");
    // Renew a minute early so a token never expires mid-request.
    this.token = { value: parsed.data.access_token, expiresAt: now + Math.max(0, parsed.data.expires_in - 60) * 1000 };
    return this.token.value;
  }
}
