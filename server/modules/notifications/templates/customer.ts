import "server-only";
import { formatLkr } from "@/shared/format";
import type { BankDetails, OrderNotice } from "../ports";
import { renderEmail, type Block, type RenderedEmail } from "./email";

// Customer emails about an order. They link to the customer's account (`/account/orders/[number]`),
// never attach photos or proofs, and mention only the order number, items and totals.

export interface CustomerView {
  readonly order: OrderNotice;
  /** The site's origin, e.g. https://www.secretlife.lk. */
  readonly appUrl: string;
}

const firstName = (order: OrderNotice): string => order.contactName.split(/\s+/)[0] ?? order.contactName;
export const orderLink = (v: CustomerView): string => `${v.appUrl}/account/orders/${encodeURIComponent(v.order.number)}`;

function summary(order: OrderNotice): Block[] {
  return [
    { kind: "list", items: order.items.map((item) => `${item.qty} × ${item.productName}`) },
    { kind: "rows", rows: [["Order", `#${order.number}`], ["Total", formatLkr(order.totalCents)]] },
  ];
}

function bankBlocks(v: CustomerView, bank: BankDetails): Block[] {
  return [
    { kind: "p", text: "Please pay by bank transfer to the account below, using your order number as the reference. Then upload a photo of the slip from your order page." },
    { kind: "rows", rows: [["Bank", bank.bank], ["Branch", bank.branch], ["Account name", bank.accountName], ["Account number", bank.accountNumber], ["Reference", v.order.number]] },
    { kind: "button", label: "Upload your bank slip", href: orderLink(v) },
  ];
}

export function orderReceivedEmail(v: CustomerView & { readonly bank: BankDetails }): RenderedEmail {
  const next: Block[] = v.order.paymentMethod === "bank"
    ? bankBlocks(v, v.bank)
    : [{ kind: "p", text: "We're confirming your card payment with PayHere. You'll get another email as soon as it's through." }, { kind: "button", label: "View your order", href: orderLink(v) }];
  return renderEmail(`We've received your order #${v.order.number}`, [
    { kind: "heading", text: `Thank you, ${firstName(v.order)}!` },
    { kind: "p", text: `We've received your order #${v.order.number}.` },
    ...summary(v.order),
    ...next,
  ]);
}

export function paymentSucceededEmail(v: CustomerView): RenderedEmail {
  return renderEmail(`Payment received for order #${v.order.number}`, [
    { kind: "heading", text: "Payment received" },
    { kind: "p", text: `Thank you, ${firstName(v.order)}. We've received your payment for order #${v.order.number}.` },
    ...summary(v.order),
    { kind: "p", text: "What happens next: our designers prepare your frame and send you a proof to approve before anything is printed. You can follow every step on your order page." },
    { kind: "button", label: "Track your order", href: orderLink(v) },
  ]);
}

export function paymentFailedEmail(v: CustomerView): RenderedEmail {
  return renderEmail(`Your payment for order #${v.order.number} didn't go through`, [
    { kind: "heading", text: "Your payment didn't go through" },
    { kind: "p", text: `The card payment for order #${v.order.number} wasn't completed. No money was taken for this attempt. You can try again; your order is saved.` },
    { kind: "button", label: "Try the payment again", href: `${v.appUrl}/checkout/complete?order=${encodeURIComponent(v.order.number)}` },
  ]);
}

/** A bank-transfer order lapsed unpaid (the expiry job, prompt 12). */
export function orderExpiredEmail(v: CustomerView): RenderedEmail {
  return renderEmail(`Order #${v.order.number} was not paid in time`, [
    { kind: "heading", text: "We didn't receive your bank transfer" },
    { kind: "p", text: `Hi ${firstName(v.order)}, the time to pay for order #${v.order.number} by bank transfer has passed, so we haven't started on it.` },
    { kind: "p", text: "If you've already paid, upload your bank slip from your order page and we'll pick it up straight away. If you still want the order, contact us and we'll help." },
    { kind: "button", label: "View your order", href: orderLink(v) },
  ]);
}

export function paymentRefundedEmail(v: CustomerView & { readonly amountCents: number }): RenderedEmail {
  return renderEmail(`Refund for order #${v.order.number}`, [
    { kind: "heading", text: "We've sent your refund" },
    { kind: "p", text: `We've refunded ${formatLkr(v.amountCents)} for order #${v.order.number} to the card you paid with. Banks usually take 5 to 10 working days to show it.` },
    { kind: "button", label: "View your order", href: orderLink(v) },
  ]);
}

export function proofSentEmail(v: CustomerView & { readonly proofUrl: string; readonly version: number }): RenderedEmail {
  return renderEmail(`Your design proof for order #${v.order.number} is ready`, [
    { kind: "heading", text: "Your design proof is ready" },
    { kind: "p", text: `Hi ${firstName(v.order)}, version ${v.version} of your design for order #${v.order.number} is ready. Please check names, dates and spelling, then approve it or tell us what to change.` },
    { kind: "button", label: "Review your proof", href: v.proofUrl },
    { kind: "note", text: "The link works for 30 days, and you'll need to log in to your Secret Life account. Printing starts only after you approve." },
  ]);
}

export function proofReminderEmail(v: CustomerView): RenderedEmail {
  return renderEmail(`Your proof for order #${v.order.number} is waiting`, [
    { kind: "heading", text: "Your proof is waiting for you" },
    { kind: "p", text: `Hi ${firstName(v.order)}, just a gentle reminder: your design proof for order #${v.order.number} is waiting. We start printing as soon as you approve.` },
    { kind: "button", label: "Review your proof", href: `${orderLink(v)}/proof` },
  ]);
}

export function orderReadyEmail(v: CustomerView): RenderedEmail {
  return renderEmail(`Your order #${v.order.number} is ready`, [
    { kind: "heading", text: "Your order is ready" },
    { kind: "p", text: `Good news, ${firstName(v.order)}! Order #${v.order.number} is done. It will be handed to our courier within the next 2–3 days.` },
    ...summary(v.order),
    { kind: "p", text: "If you have a question about your delivery, just reply to this email." },
    { kind: "button", label: "View your order", href: orderLink(v) },
  ]);
}

export function orderShippedEmail(v: CustomerView): RenderedEmail {
  const shipment = v.order.shipment;
  const tracking: Block[] = shipment
    ? [{ kind: "rows", rows: [["Courier", shipment.courier], ["Tracking number", shipment.tracking]] }, ...(shipment.trackingUrl ? [{ kind: "button", label: `Track with ${shipment.courier}`, href: shipment.trackingUrl } as const] : [])]
    : [];
  return renderEmail(`Order #${v.order.number} is on its way`, [
    { kind: "heading", text: "Your order is on its way" },
    { kind: "p", text: `Good news, ${firstName(v.order)}! Order #${v.order.number} has left our studio.` },
    ...tracking,
    { kind: "p", text: "You can follow it from your order page too." },
    { kind: "button", label: "View your order", href: orderLink(v) },
  ]);
}

export function orderCancelledEmail(v: CustomerView & { readonly refundSuggested: boolean }): RenderedEmail {
  const refund = v.refundSuggested ? "As you've already paid, we'll refund you in full. You'll get an email when the refund is sent." : "No payment was taken for this order.";
  return renderEmail(`Order #${v.order.number} has been cancelled`, [
    { kind: "heading", text: "Your order has been cancelled" },
    { kind: "p", text: `Order #${v.order.number} has been cancelled. ${refund}` },
    { kind: "p", text: "If you didn't expect this, just reply to this email and we'll help." },
    { kind: "button", label: "View your order", href: orderLink(v) },
  ]);
}

export function reviewRequestEmail(v: CustomerView & { readonly reviewUrl: string }): RenderedEmail {
  return renderEmail("How do you like your Secret Life frame?", [
    { kind: "heading", text: "How did we do?" },
    { kind: "p", text: `Hi ${firstName(v.order)}, we hope you love your frame from order #${v.order.number}. A short review helps other customers find us, and it means a lot to our small team.` },
    { kind: "button", label: "Leave a Google review", href: v.reviewUrl },
  ]);
}
