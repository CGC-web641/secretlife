import "server-only";
import { z } from "zod";
import type { Clock } from "@/server/adapters/clock";
import type { Random } from "@/server/adapters/random";
import type { RateLimiter, RateLimitRule } from "@/server/adapters/rate-limit/types";
import type { DbOrTx } from "@/server/db/client";
import type { RequestContext } from "@/server/domain/request-context";
import type { Logger } from "@/server/lib/logger";
import { constantTimeEqual, verifyNotifySig } from "./payhere";
import type { PaymentRepository, PayHereConfig } from "./ports";
import type { ReportOutcome, VerifiedPaymentService } from "./verified-payment.service";

/** Rejected notifies stored per IP per minute; beyond that they're only logged (no table bloat). */
export const REJECTED_NOTIFY_RATE_LIMIT: RateLimitRule = { limit: 30, windowSeconds: 60 };

const text = (max: number) => z.string().max(max);

/**
 * The notify fields we use (Checkout API, "Listening to Payment Notification"). Strict on what we
 * pick; other fields PayHere may add are ignored rather than rejected, so a new field can never
 * make us drop a real payment.
 */
const NotifySchema = z.strictObject({
  merchant_id: text(32).min(1),
  order_id: z.string().regex(/^[A-Za-z0-9-]{1,50}$/),
  payment_id: z.string().regex(/^[A-Za-z0-9]{1,40}$/),
  payhere_amount: z.string().regex(/^[0-9]{1,12}(\.[0-9]{1,2})?$/),
  payhere_currency: z.string().regex(/^[A-Z]{3}$/),
  status_code: z.string().regex(/^-?[0-9]{1,2}$/),
  md5sig: text(64).min(1),
  method: text(30).optional(),
  status_message: text(200).optional(),
  card_no: text(30).optional(),
  card_holder_name: text(200).optional(),
  card_expiry: text(10).optional(),
  custom_1: text(200).optional(),
  custom_2: text(200).optional(),
});
type NotifyFields = z.infer<typeof NotifySchema>;
const FIELDS = Object.keys(NotifySchema.shape);

export type NotifyOutcome = ReportOutcome | "malformed" | "rejected";

/** Known fields only; a repeated field makes the body malformed. */
function pickFields(form: URLSearchParams): NotifyFields | null {
  const picked: Record<string, string> = {};
  for (const name of FIELDS) {
    const values = form.getAll(name);
    if (values.length > 1) return null;
    if (values[0] !== undefined) picked[name] = values[0];
  }
  const parsed = NotifySchema.safeParse(picked);
  return parsed.success ? parsed.data : null;
}

/** What gets stored: no card holder name, no expiry, no signature, the card's last 4 digits only. */
export function redactNotify(f: NotifyFields): Record<string, unknown> {
  const last4 = f.card_no?.replace(/\D/g, "").slice(-4);
  return {
    merchant_id: f.merchant_id, order_id: f.order_id, payment_id: f.payment_id, payhere_amount: f.payhere_amount,
    payhere_currency: f.payhere_currency, status_code: f.status_code,
    ...(f.status_message ? { status_message: f.status_message } : {}),
    ...(f.method ? { method: f.method } : {}),
    ...(last4 ? { card_last4: last4 } : {}),
  };
}

export interface NotifyDeps {
  readonly db: DbOrTx;
  readonly clock: Clock;
  readonly random: Random;
  readonly log: Logger;
  readonly rateLimiter: RateLimiter;
  readonly payments: PaymentRepository;
  readonly verified: VerifiedPaymentService;
  readonly config: Pick<PayHereConfig, "merchantId" | "merchantSecret">;
}

/**
 * PayHere's server-to-server notify (R2): parse, check the merchant and the `md5sig` in constant
 * time, then hand the verified report to `processVerifiedNotify`. Anything unverifiable is stored
 * (redacted, rate-limited) for forensics and changes nothing. Never trusts the request's origin.
 */
export class PayHereNotifyHandler {
  constructor(private readonly d: NotifyDeps) {}

  async handle(rc: RequestContext, form: URLSearchParams): Promise<NotifyOutcome> {
    const fields = pickFields(form);
    if (!fields) return this.done("malformed", null);
    const merchantOk = constantTimeEqual(fields.merchant_id, this.d.config.merchantId);
    const sigOk = merchantOk && verifyNotifySig({
      merchantId: fields.merchant_id, orderId: fields.order_id, payhereAmount: fields.payhere_amount,
      payhereCurrency: fields.payhere_currency, statusCode: fields.status_code, md5sig: fields.md5sig,
    }, this.d.config.merchantSecret);
    if (!sigOk) {
      await this.storeRejected(rc, fields);
      return this.done("rejected", fields.order_id);
    }
    const outcome = await this.d.verified.processVerifiedNotify(rc, {
      payhereOrderId: fields.order_id, paymentId: fields.payment_id, statusCode: fields.status_code,
      amount: fields.payhere_amount, currency: fields.payhere_currency, redacted: redactNotify(fields),
    }, "notify");
    return this.done(outcome, fields.order_id);
  }

  private async storeRejected(rc: RequestContext, fields: NotifyFields): Promise<void> {
    const decision = await this.d.rateLimiter.hit(`payhere-notify-rejected:ip:${rc.ip ?? "unknown"}`, REJECTED_NOTIFY_RATE_LIMIT);
    if (!decision.allowed) return;
    await this.d.payments.insertEvent(this.d.db, {
      id: this.d.random.uuid(), receivedAt: this.d.clock.now(), payhereOrderId: fields.order_id, payherePaymentId: null,
      statusCode: Number(fields.status_code), sigValid: false, amountMatch: false, processed: false, source: "notify",
      payloadRedacted: redactNotify(fields),
    });
  }

  private done(outcome: NotifyOutcome, payhereOrderId: string | null): NotifyOutcome {
    const level = outcome === "applied" || outcome === "duplicate" || outcome === "no_change" ? "info" : "warn";
    this.d.log[level]("payhere.notify", { outcome, payhereOrderId });
    return outcome;
  }
}
