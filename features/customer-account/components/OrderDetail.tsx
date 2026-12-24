import Image from "next/image";
import Link from "next/link";
import { formatDateTime } from "@/lib/format";
import { formatLkr } from "@/shared/format";
import { PAYMENT_LABELS, STAGE_LABELS, type OrderSummaryView } from "./Orders";

// The customer's order page (prompt 10): everything about one order, server-rendered from DTOs.

export interface OrderDetailView extends OrderSummaryView {
  readonly paymentStatus: string;
  readonly items: readonly {
    productName: string; sizeLabel: string; colourName: string | null; frameTypeName: string | null; qty: number; unitPriceCents: number;
    personalisation: Readonly<Record<string, string>>;
    photos: readonly { slot: number; thumbUrl: string | null }[];
  }[];
  readonly timeline: readonly { type: string; at: string }[];
  readonly payment: { subtotalCents: number; addonsCents: number; shippingCents: number; discountCents: number; totalCents: number };
  readonly shipment: { courier: string; tracking: string; shippedAt: string; trackingUrl: string | null } | null;
  readonly delivery: { name: string; phone: string; address: string; apartment: string | null; city: string; district: string; postalCode: string | null };
}

export interface RefundsView {
  readonly refundedCents: number;
  readonly refunds: readonly { readonly amountCents: number; readonly at: string }[];
}

/** The proof callout: shown while a proof waits for the customer, or to look back at the latest one. */
export interface ProofLinkView {
  readonly href: string;
  readonly waiting: boolean;
  readonly version: number;
}

/** The bank-slip panel shows only while a bank-transfer order is still unpaid. */
export function needsBankSlip(order: Pick<OrderDetailView, "paymentMethod" | "paymentStatus">): boolean {
  return order.paymentMethod === "bank" && order.paymentStatus === "pending";
}

/** WhatsApp chat with the shop, pre-filled with the order number. */
export function supportLink(whatsappUrl: string, orderNumber: string): string {
  return `${whatsappUrl}?text=${encodeURIComponent(`Hi Secret Life, I have a question about order #${orderNumber}.`)}`;
}

/** What each customer-visible event means. */
const EVENT_LABELS: Readonly<Record<string, string>> = {
  "order.created": "Order placed",
  "payment.succeeded": "Payment received",
  "payment.slip_submitted": "Bank slip received",
  "payment.bank_verified": "Bank transfer confirmed",
  "payment.refunded": "Refund issued",
  "order.design_started": "Design started",
  "proof.sent": "Proof sent to you",
  "proof.approved": "You approved the proof",
  "proof.approval_recorded": "Proof approved",
  "proof.changes_requested": "You asked for changes",
  "proof.changes_recorded": "Changes requested",
  "order.ready_to_ship": "Order ready",
  "order.shipped": "Shipped",
  "order.cancelled": "Order cancelled",
};
const eventLabel = (type: string): string => EVENT_LABELS[type] ?? "Order updated";

function Money({ label, cents }: { label: string; cents: number }) {
  return <div className="flex justify-between"><dt>{label}</dt><dd>{formatLkr(cents)}</dd></div>;
}

function Photos({ photos }: { photos: OrderDetailView["items"][number]["photos"] }) {
  if (photos.length === 0) return null;
  return (
    <ul className="mt-2 flex flex-wrap gap-2" aria-label="Your photos">
      {photos.map((photo) => (
        <li key={photo.slot} className="relative grid h-20 w-16 place-items-center overflow-hidden border border-line bg-paper text-[10px] text-stone">
          {photo.thumbUrl ? <Image src={photo.thumbUrl} alt={`Your photo ${photo.slot}`} fill sizes="64px" unoptimized className="object-cover" /> : <span>Photo {photo.slot}</span>}
        </li>
      ))}
    </ul>
  );
}

function ProofCallout({ proof }: { proof: ProofLinkView }) {
  return (
    <section aria-labelledby="proof" className={`border p-5 ${proof.waiting ? "border-burgundy bg-burgundy/5" : "border-line"}`}>
      <h2 id="proof" className="eyebrow">Design proof</h2>
      <p className="mt-2 text-sm">{proof.waiting ? `Version ${proof.version} of your design is ready. Please approve it or tell us what to change.` : `Version ${proof.version} of your design.`}</p>
      <Link href={proof.href} className="link-underline mt-3 inline-block text-sm">{proof.waiting ? "Review your proof" : "View the proof"}</Link>
    </section>
  );
}

function Tracking({ shipment }: { shipment: NonNullable<OrderDetailView["shipment"]> }) {
  return (
    <section aria-labelledby="tracking"><h2 id="tracking" className="eyebrow mb-3">Tracking</h2>
      <p className="text-sm">Shipped {formatDateTime(shipment.shippedAt)} with {shipment.courier}. Tracking number <span className="font-mono">{shipment.tracking}</span>.</p>
      {shipment.trackingUrl && <a href={shipment.trackingUrl} target="_blank" rel="noopener noreferrer" className="link-underline mt-2 inline-block text-sm">Track with {shipment.courier}</a>}
    </section>
  );
}

export function OrderDetail({ order, whatsappUrl, proof, refunds, receiptHref }: { order: OrderDetailView; whatsappUrl: string; proof: ProofLinkView | null; refunds: RefundsView; receiptHref: string }) {
  const d = order.delivery;
  return (
    <div className="space-y-8">
      <p className="text-sm text-stone">Placed {formatDateTime(order.placedAt)} · {STAGE_LABELS[order.stage]} · {PAYMENT_LABELS[order.paymentMethod]}</p>
      {proof && <ProofCallout proof={proof} />}
      {order.stage === "ready_to_ship" && <p className="border border-line bg-paper p-5 text-sm">Your order is ready. It will be handed to our courier within the next 2–3 days.</p>}
      {order.shipment && <Tracking shipment={order.shipment} />}
      <section aria-labelledby="timeline"><h2 id="timeline" className="eyebrow mb-3">Timeline</h2>
        <ol className="space-y-2 border-l border-stone/40 pl-4 text-sm">
          {order.timeline.map((event) => <li key={`${event.type}-${event.at}`}><span className="font-medium">{eventLabel(event.type)}</span> <span className="text-stone">{formatDateTime(event.at)}</span></li>)}
        </ol>
      </section>
      <section aria-labelledby="items"><h2 id="items" className="eyebrow mb-3">Items</h2>
        <ul className="divide-y divide-line border-y border-line text-sm">
          {order.items.map((item, i) => (
            <li key={`${item.productName}-${i}`} className="py-3">
              <p>{item.qty} × {item.productName} <span className="text-stone">({item.sizeLabel}{item.colourName && `, ${item.colourName}`}{item.frameTypeName && `, ${item.frameTypeName}`})</span> · {formatLkr(item.unitPriceCents)}</p>
              {Object.entries(item.personalisation).map(([key, value]) => <p key={key} className="text-stone">{key}: {value}</p>)}
              <Photos photos={item.photos} />
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="payment"><h2 id="payment" className="eyebrow mb-3">Payment</h2>
        <dl className="max-w-sm space-y-1 text-sm">
          <Money label="Subtotal" cents={order.payment.subtotalCents} />
          {order.payment.addonsCents > 0 && <Money label="Add-ons" cents={order.payment.addonsCents} />}
          <Money label="Delivery" cents={order.payment.shippingCents} />
          {order.payment.discountCents > 0 && <Money label="Discount" cents={-order.payment.discountCents} />}
          <div className="flex justify-between border-t border-stone/40 pt-1 font-medium"><dt>Total</dt><dd>{formatLkr(order.payment.totalCents)}</dd></div>
          {refunds.refunds.map((r) => <Money key={r.at} label={`Refunded ${formatDateTime(r.at)}`} cents={-r.amountCents} />)}
        </dl>
        <Link href={receiptHref} className="link-underline mt-3 inline-block text-sm">Receipt</Link>
      </section>
      <section aria-labelledby="delivery"><h2 id="delivery" className="eyebrow mb-3">Delivery</h2>
        <address className="text-sm not-italic leading-relaxed">{d.name}<br />{d.address}{d.apartment && `, ${d.apartment}`}<br />{d.city}, {d.district}{d.postalCode && ` ${d.postalCode}`}<br />{d.phone}</address>
        <p className="mt-1 text-xs text-stone">Part of the address and phone number are hidden here. Your full details are in your address book.</p>
      </section>
      <p className="text-sm">Questions about this order? <a href={supportLink(whatsappUrl, order.number)} target="_blank" rel="noopener noreferrer" className="link-underline">Message us on WhatsApp</a>.</p>
    </div>
  );
}
