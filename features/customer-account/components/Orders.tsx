import Link from "next/link";
import { formatDateTime } from "@/lib/format";
import { formatLkr } from "@/shared/format";

// Server-rendered order views for the account area. Data arrives as DTOs through props.

export type OrderStageView = "awaiting_payment" | "new" | "designing" | "proof_sent" | "production" | "shipped" | "cancelled";

/** What each stage means to the customer. */
export const STAGE_LABELS: Readonly<Record<OrderStageView, string>> = {
  awaiting_payment: "Awaiting payment",
  new: "Order received",
  designing: "Being designed",
  proof_sent: "Proof ready for you",
  production: "Printing and framing",
  shipped: "On its way",
  cancelled: "Cancelled",
};

const PAYMENT_LABELS = { card: "Card (PayHere)", cod: "Cash on delivery", bank: "Bank transfer" } as const;

export interface OrderSummaryView {
  readonly number: string;
  readonly placedAt: string;
  readonly stage: OrderStageView;
  readonly paymentMethod: keyof typeof PAYMENT_LABELS;
  readonly totalCents: number;
  readonly itemCount: number;
}

export interface OrderDetailView extends OrderSummaryView {
  readonly items: readonly { productName: string; sizeLabel: string; colourName: string | null; qty: number; unitPriceCents: number; personalisation: Readonly<Record<string, string>> }[];
  readonly timeline: readonly { type: string; at: string }[];
  readonly payment: { subtotalCents: number; addonsCents: number; shippingCents: number; discountCents: number; totalCents: number };
  readonly delivery: { name: string; phone: string; address: string; apartment: string | null; city: string; district: string; postalCode: string | null };
}

const timelineLabel = (type: string): string => STAGE_LABELS[type as OrderStageView] ?? type.replaceAll("_", " ");

export function OrderStatusCard({ order }: { order: OrderSummaryView }) {
  return (
    <section aria-labelledby="latest-order" className="border border-neutral-200 p-5">
      <h2 id="latest-order" className="eyebrow">Latest order</h2>
      <p className="mt-2 text-lg">#{order.number} · {STAGE_LABELS[order.stage]}</p>
      <p className="mt-1 text-sm text-neutral-700">Placed {formatDateTime(order.placedAt)} · {formatLkr(order.totalCents)}</p>
      <Link href={`/account/orders/${order.number}`} className="link-underline mt-3 inline-block text-sm">View order</Link>
    </section>
  );
}

export function OrdersTable({ orders }: { orders: readonly OrderSummaryView[] }) {
  return (
    <table className="w-full text-left text-sm">
      <caption className="sr-only">Your orders, newest first</caption>
      <thead className="border-b border-neutral-300 text-xs uppercase tracking-[0.2em] text-neutral-600">
        <tr><th scope="col" className="py-2">Order</th><th scope="col">Placed</th><th scope="col">Status</th><th scope="col" className="text-right">Total</th></tr>
      </thead>
      <tbody className="divide-y divide-neutral-200">
        {orders.map((order) => (
          <tr key={order.number}>
            <td className="py-3"><Link href={`/account/orders/${order.number}`} className="link-underline">#{order.number}</Link></td>
            <td>{formatDateTime(order.placedAt)}</td>
            <td>{STAGE_LABELS[order.stage]}</td>
            <td className="text-right">{formatLkr(order.totalCents)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Money({ label, cents }: { label: string; cents: number }) {
  return <div className="flex justify-between"><dt>{label}</dt><dd>{formatLkr(cents)}</dd></div>;
}

export function OrderDetail({ order, whatsappUrl }: { order: OrderDetailView; whatsappUrl: string }) {
  const d = order.delivery;
  return (
    <div className="space-y-8">
      <p className="text-sm text-neutral-700">Placed {formatDateTime(order.placedAt)} · {STAGE_LABELS[order.stage]} · {PAYMENT_LABELS[order.paymentMethod]}</p>
      <section aria-labelledby="timeline"><h2 id="timeline" className="eyebrow mb-3">Timeline</h2>
        <ol className="space-y-2 border-l border-neutral-300 pl-4 text-sm">
          {order.timeline.map((event) => <li key={`${event.type}-${event.at}`}><span className="font-medium">{timelineLabel(event.type)}</span> <span className="text-neutral-600">{formatDateTime(event.at)}</span></li>)}
        </ol>
      </section>
      <section aria-labelledby="items"><h2 id="items" className="eyebrow mb-3">Items</h2>
        <ul className="divide-y divide-neutral-200 border-y border-neutral-200 text-sm">
          {order.items.map((item, i) => (
            <li key={`${item.productName}-${i}`} className="py-3">
              <p>{item.qty} × {item.productName} <span className="text-neutral-600">({item.sizeLabel}{item.colourName && `, ${item.colourName}`})</span> · {formatLkr(item.unitPriceCents)}</p>
              {Object.entries(item.personalisation).map(([key, value]) => <p key={key} className="text-neutral-700">{key}: {value}</p>)}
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
          <div className="flex justify-between border-t border-neutral-300 pt-1 font-medium"><dt>Total</dt><dd>{formatLkr(order.payment.totalCents)}</dd></div>
        </dl>
      </section>
      <section aria-labelledby="delivery"><h2 id="delivery" className="eyebrow mb-3">Delivery</h2>
        <address className="text-sm not-italic leading-relaxed">{d.name}<br />{d.address}{d.apartment && `, ${d.apartment}`}<br />{d.city}, {d.district}{d.postalCode && ` ${d.postalCode}`}<br />{d.phone}</address>
      </section>
      <p className="text-sm">Questions about this order? <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className="link-underline">Message us on WhatsApp</a>.</p>
    </div>
  );
}
