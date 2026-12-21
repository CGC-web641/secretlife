import "server-only";
import { z } from "zod";
import { outboxTokenContext } from "@/server/lib/outbox/outbox";
import {
  orderCancelledEmail, orderExpiredEmail, orderReadyEmail, orderReceivedEmail, orderShippedEmail, paymentFailedEmail, paymentRefundedEmail, paymentSucceededEmail,
  proofReminderEmail, proofSentEmail, reviewRequestEmail, type CustomerView,
} from "../templates/customer";
import { staffPaymentEmail } from "../templates/staff";
import { defineMessage, type MessageEnv } from "./definition";

// Customer messages about an order. Addressed to the email the order was placed with.

export const OrderRef = z.object({ orderId: z.uuid(), number: z.string().min(1).max(40) });
const PAYMENT_METHOD = z.enum(["card", "bank"]);

async function customerView(p: { readonly orderId: string }, env: MessageEnv): Promise<CustomerView | null> {
  const order = await env.orders.notice(env.db, p.orderId);
  return order ? { order, appUrl: env.appUrl } : null;
}

const toCustomer = (v: CustomerView): readonly string[] => [v.order.contactEmail];

export const orderReceived = defineMessage({
  type: "order.received", audience: "customer", urgent: true,
  payload: OrderRef.extend({ method: PAYMENT_METHOD }),
  load: async (p, env) => { const v = await customerView(p, env); return v && { ...v, bank: env.config.bankDetails }; },
  recipients: toCustomer,
  render: orderReceivedEmail,
});

export const paymentSucceeded = defineMessage({
  type: "payment.succeeded", audience: "customer", urgent: true,
  payload: OrderRef.extend({ method: PAYMENT_METHOD }),
  load: async (p, env) => { const v = await customerView(p, env); return v && { ...v, method: p.method }; },
  recipients: toCustomer,
  render: paymentSucceededEmail,
  // The studio hears about every paid order too.
  copies: (v, env) => [{ to: [env.config.supportEmail], email: staffPaymentEmail({ appUrl: env.appUrl, number: v.order.number, method: v.method }), replyTo: env.config.supportEmail }],
});

export const paymentFailed = defineMessage({
  type: "payment.failed", audience: "customer", urgent: true,
  payload: OrderRef.extend({ statusCode: z.number().int() }),
  load: customerView,
  recipients: toCustomer,
  render: paymentFailedEmail,
});

/** A bank-transfer order that lapsed unpaid (the hourly expiry job): not urgent, so it waits out quiet hours. */
export const orderExpired = defineMessage({
  type: "order.expired", audience: "customer",
  payload: OrderRef,
  load: customerView,
  recipients: toCustomer,
  render: orderExpiredEmail,
});

export const paymentRefunded = defineMessage({
  type: "payment.refunded", audience: "customer", urgent: true,
  payload: OrderRef.extend({ amountCents: z.number().int().positive() }),
  load: async (p, env) => { const v = await customerView(p, env); return v && { ...v, amountCents: p.amountCents }; },
  recipients: toCustomer,
  render: paymentRefundedEmail,
});

/** Emailed only when the studio chose the email channel; WhatsApp proofs go from the staff's phone. */
export const proofSent = defineMessage({
  type: "proof.sent", audience: "customer", redact: ["tokenEnc"],
  payload: OrderRef.extend({ proofId: z.uuid(), version: z.number().int().positive(), channel: z.enum(["whatsapp", "email"]), tokenEnc: z.string().min(1) }),
  load: async (p, env) => {
    if (p.channel !== "email") return null;
    const v = await customerView(p, env);
    if (!v) return null;
    const token = await env.secretBox.decrypt(p.tokenEnc, outboxTokenContext("proof.sent", p.proofId));
    return { ...v, version: p.version, proofUrl: `${env.appUrl}/proof/${token}` };
  },
  recipients: toCustomer,
  render: proofSentEmail,
});

export const proofReminder = defineMessage({
  type: "proof.reminder", audience: "customer",
  payload: OrderRef.extend({ proofId: z.uuid() }),
  load: customerView,
  recipients: toCustomer,
  render: proofReminderEmail,
});

/** Staff pressed "Ready to ship". */
export const orderReady = defineMessage({
  type: "order.ready_to_ship", audience: "customer",
  payload: OrderRef,
  load: customerView,
  recipients: toCustomer,
  render: orderReadyEmail,
});

export const orderShipped = defineMessage({
  type: "order.shipped", audience: "customer",
  payload: OrderRef.extend({ courier: z.string().min(1), tracking: z.string().min(1) }),
  load: customerView,
  recipients: toCustomer,
  render: orderShippedEmail,
});

export const orderCancelled = defineMessage({
  type: "order.cancelled", audience: "customer",
  payload: OrderRef.extend({ refundSuggested: z.boolean() }),
  load: async (p, env) => { const v = await customerView(p, env); return v && { ...v, refundSuggested: p.refundSuggested }; },
  recipients: toCustomer,
  render: orderCancelledEmail,
});

/** Skipped until the owner sets the Google review link. */
export const reviewRequest = defineMessage({
  type: "review.request", audience: "customer",
  payload: OrderRef,
  load: async (p, env) => {
    const reviewUrl = env.config.googleReviewUrl;
    const v = reviewUrl ? await customerView(p, env) : null;
    return v && reviewUrl ? { ...v, reviewUrl } : null;
  },
  recipients: toCustomer,
  render: reviewRequestEmail,
});

export const CUSTOMER_MESSAGES = [orderReceived, paymentSucceeded, paymentFailed, orderExpired, paymentRefunded, proofSent, proofReminder, orderReady, orderShipped, orderCancelled, reviewRequest] as const;
