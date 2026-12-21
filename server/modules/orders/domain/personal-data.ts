import "server-only";
import type { AdminRole } from "@/server/domain/request-context";
import type { OrderStage } from "@/shared/schemas/orders";

/** Stages a designer works on: they see the customer's details in full. */
export const ACTIVE_STAGES: readonly OrderStage[] = ["new", "designing", "proof_sent", "production", "ready_to_ship"];
/** A designer still sees a shipped order's details for this long (delivery problems, remakes). */
export const DESIGNER_SHIPPED_WINDOW_MS = 30 * 24 * 60 * 60_000;

export interface ContactDetails {
  readonly name: string;
  readonly email: string;
  readonly phone: string;
  readonly address: string;
  readonly apartment: string | null;
  readonly postalCode: string | null;
}

/**
 * Whether a staff member sees this order's personal data (security guide §11, prompt 09). Owners
 * always do. Designers do for orders in the studio (new → ready to ship) and for 30 days after
 * shipping; not for unpaid, cancelled or older shipped orders.
 */
export function seesPersonalData(role: AdminRole, order: { readonly stage: OrderStage; readonly shippedAt: Date | null }, now: Date): boolean {
  if (role === "owner") return true;
  if (ACTIVE_STAGES.includes(order.stage)) return true;
  if (order.stage !== "shipped" || order.shippedAt === null) return false;
  return now.getTime() - order.shippedAt.getTime() <= DESIGNER_SHIPPED_WINDOW_MS;
}

const HIDDEN = "Hidden";

/** First name and last initial: "Nethmi P." (enough to recognise an order, not to contact anyone). */
export function maskName(name: string): string {
  const parts = name.trim().split(/\s+/);
  const first = parts[0] ?? "";
  const last = parts.length > 1 ? parts.at(-1) : undefined;
  return last ? `${first} ${last[0]?.toUpperCase() ?? ""}.` : first;
}

/** The masked contact: the city and district stay (they are on the card), the rest is hidden. */
export function maskContact(contact: ContactDetails): ContactDetails {
  return {
    name: maskName(contact.name),
    email: HIDDEN,
    phone: `•••• ${contact.phone.slice(-2)}`,
    address: HIDDEN,
    apartment: null,
    postalCode: null,
  };
}

/** Events a customer may see on their own order's timeline: no notes, checks or payment reviews. */
export const CUSTOMER_EVENT_TYPES: ReadonlySet<string> = new Set([
  "order.created", "payment.succeeded", "payment.slip_submitted", "payment.bank_verified", "payment.refunded",
  "order.design_started", "proof.sent", "proof.approved", "proof.changes_requested", "proof.approval_recorded", "proof.changes_recorded",
  "order.ready_to_ship", "order.shipped", "order.cancelled",
]);

/** "45/2, Temple Road" → "45/2•••••••••••••": the first few characters, the rest hidden. */
export function maskAddressLine(line: string): string {
  const keep = Math.min(4, Math.ceil(line.length / 4));
  return `${line.slice(0, keep)}${"•".repeat(Math.max(3, line.length - keep))}`;
}

/** "+94771234567" → "•••• 4567". */
export function maskPhone(phone: string): string {
  return `•••• ${phone.replace(/\D/g, "").slice(-4)}`;
}
