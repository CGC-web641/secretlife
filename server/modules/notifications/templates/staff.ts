import "server-only";
import { formatLkr } from "@/shared/format";
import { renderEmail, type Block, type RenderedEmail } from "./email";

// Studio notices, staff sign-in links and owner alerts. Alerts carry no personal data beyond the
// order number: a short fact and a link into the admin area.

const STAFF_FOOTER = "Secret Life admin · Sent automatically by the shop.";

export const adminOrderLink = (appUrl: string, number: string): string => `${appUrl}/admin/orders?q=${encodeURIComponent(number)}`;

export function staffPaymentEmail(v: { readonly appUrl: string; readonly number: string; readonly method: "card" | "bank" }): RenderedEmail {
  return renderEmail(`Paid: order #${v.number}`, [
    { kind: "heading", text: `Order #${v.number} is paid` },
    { kind: "p", text: v.method === "card" ? "The card payment was confirmed by PayHere. The order is ready for design." : "The bank transfer was verified. The order is ready for design." },
    { kind: "button", label: "Open the order", href: adminOrderLink(v.appUrl, v.number) },
  ], STAFF_FOOTER);
}

export function slipSubmittedEmail(v: { readonly appUrl: string; readonly number: string }): RenderedEmail {
  return renderEmail(`Bank slip to check: order #${v.number}`, [
    { kind: "heading", text: "A bank slip was uploaded" },
    { kind: "p", text: `The customer uploaded a bank slip for order #${v.number}. Check it against the bank statement, then verify the payment.` },
    { kind: "button", label: "Open the order", href: adminOrderLink(v.appUrl, v.number) },
  ], STAFF_FOOTER);
}

export function proofDecidedEmail(v: { readonly appUrl: string; readonly number: string; readonly version: number; readonly decision: "approved" | "changes_requested"; readonly note: string | null }): RenderedEmail {
  const approved = v.decision === "approved";
  return renderEmail(approved ? `Proof approved: order #${v.number}` : `Changes requested: order #${v.number}`, [
    { kind: "heading", text: approved ? "The customer approved the proof" : "The customer asked for changes" },
    { kind: "p", text: approved ? `Proof version ${v.version} of order #${v.number} was approved. The order moved to production.` : `The customer asked for changes to proof version ${v.version} of order #${v.number}. The order is back in design.` },
    ...(v.note ? [{ kind: "p", text: `Their note: ${v.note}` } as const] : []),
    { kind: "button", label: "Open the order", href: adminOrderLink(v.appUrl, v.number) },
  ], STAFF_FOOTER);
}

/** A new product review. No reviewer details: the owner reads it in Admin → Reviews. */
export function reviewPostedEmail(v: { readonly appUrl: string; readonly rating: number }): RenderedEmail {
  const stars = `${v.rating} star${v.rating === 1 ? "" : "s"}`;
  return renderEmail(`New review: ${stars}`, [
    { kind: "heading", text: "A customer reviewed a product" },
    { kind: "p", text: `A new ${stars} review is on the shop now. You can hide it from Admin → Reviews if it breaks the rules.` },
    { kind: "button", label: "Open reviews", href: `${v.appUrl}/admin/reviews` },
  ], STAFF_FOOTER);
}

export function staffInviteEmail(v: { readonly name: string; readonly link: string }): RenderedEmail {
  return renderEmail("You're invited to the Secret Life admin", [
    { kind: "heading", text: `Hi ${v.name}` },
    { kind: "p", text: "You've been invited to the Secret Life admin. Set your password and two-step sign-in with the button below." },
    { kind: "button", label: "Accept the invitation", href: v.link },
    { kind: "note", text: "The link works once and expires in 48 hours. If you weren't expecting this, ignore this email." },
  ], STAFF_FOOTER);
}

export function staffPasswordResetEmail(v: { readonly name: string; readonly link: string }): RenderedEmail {
  return renderEmail("Reset your Secret Life admin password", [
    { kind: "heading", text: `Hi ${v.name}` },
    { kind: "p", text: "Someone asked to reset the password for your Secret Life admin account. Choose a new password with the button below." },
    { kind: "button", label: "Choose a new password", href: v.link },
    { kind: "note", text: "The link works once and expires in 30 minutes. If you didn't ask for this, ignore this email; your password stays the same." },
  ], STAFF_FOOTER);
}

/** A short factual alert for the owner. `facts` must not contain personal data. */
export function alertEmail(v: { readonly appUrl: string; readonly title: string; readonly facts: string; readonly path: string }): RenderedEmail {
  return renderEmail(`[Secret Life alert] ${v.title}`, [
    { kind: "heading", text: v.title },
    { kind: "p", text: v.facts },
    { kind: "button", label: "Open the admin", href: `${v.appUrl}${v.path}` },
  ], STAFF_FOOTER);
}

export interface DeadlineLine {
  readonly number: string;
  readonly neededBy: string;
  readonly daysLeft: number;
  readonly stage: string;
}

const STAGE_LABEL: Readonly<Record<string, string>> = { new: "New", designing: "Designing", proof_sent: "Proof sent" };

const daysText = (days: number): string =>
  days < 0 ? `${-days} day${days === -1 ? "" : "s"} late` : days === 0 ? "due today" : `${days} day${days === 1 ? "" : "s"} left`;

/** The daily list of occasions coming up for orders not yet in production (prompt 12). */
export function deadlineDigestEmail(v: { readonly appUrl: string; readonly date: string; readonly orders: readonly DeadlineLine[] }): RenderedEmail {
  return renderEmail(`[Secret Life] ${v.orders.length} order${v.orders.length === 1 ? "" : "s"} close to the customer's date`, [
    { kind: "heading", text: "Occasion dates coming up" },
    { kind: "p", text: `As of ${v.date}, these orders are due within 3 days (or late) and haven't reached production yet.` },
    { kind: "rows", rows: v.orders.map((o) => [`#${o.number}`, `${daysText(o.daysLeft)} (${o.neededBy}), ${STAGE_LABEL[o.stage] ?? o.stage}`] as const) },
    { kind: "button", label: "Open the orders board", href: `${v.appUrl}/admin/orders` },
  ], STAFF_FOOTER);
}

export interface SettlementLine {
  readonly payhereOrderId: string;
  readonly amountCents: number;
}

/** The weekly list of card payments to compare with PayHere's settlements (prompt 12). */
export function settlementSummaryEmail(v: { readonly from: string; readonly to: string; readonly totalCents: number; readonly truncated: boolean; readonly lines: readonly SettlementLine[] }): RenderedEmail {
  const blocks: Block[] = [
    { kind: "heading", text: `Card payments, ${v.from} to ${v.to}` },
    { kind: "p", text: `We recorded ${v.lines.length} card payment${v.lines.length === 1 ? "" : "s"} totalling ${formatLkr(v.totalCents)}. Compare them with the settlements in PayHere's merchant portal.` },
  ];
  if (v.lines.length > 0) blocks.push({ kind: "rows", rows: v.lines.map((l) => [l.payhereOrderId, formatLkr(l.amountCents)] as const) });
  if (v.truncated) blocks.push({ kind: "note", text: "The list was cut at 200 payments. See the orders board for the rest." });
  return renderEmail(`[Secret Life] Weekly card payments ${v.from} to ${v.to}`, blocks, STAFF_FOOTER);
}
