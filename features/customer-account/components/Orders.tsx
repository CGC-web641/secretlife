import Link from "next/link";
import { formatDateTime } from "@/lib/format";
import { formatLkr } from "@/shared/format";

// Server-rendered order views for the account area. Data arrives as DTOs through props.

export type OrderStageView = "awaiting_payment" | "new" | "designing" | "proof_sent" | "production" | "ready_to_ship" | "shipped" | "cancelled";

/** What each stage means to the customer. */
export const STAGE_LABELS: Readonly<Record<OrderStageView, string>> = {
  awaiting_payment: "Awaiting payment",
  new: "Order received",
  designing: "Being designed",
  proof_sent: "Proof ready for you",
  production: "Printing and framing",
  ready_to_ship: "Ready",
  shipped: "On its way",
  cancelled: "Cancelled",
};

export const PAYMENT_LABELS = { card: "Card (PayHere)", bank: "Bank transfer" } as const;

export interface OrderSummaryView {
  readonly number: string;
  readonly placedAt: string;
  readonly stage: OrderStageView;
  readonly paymentMethod: keyof typeof PAYMENT_LABELS;
  readonly totalCents: number;
  readonly itemCount: number;
}

export function OrderStatusCard({ order }: { order: OrderSummaryView }) {
  return (
    <section aria-labelledby="latest-order" className="border border-line p-5">
      <h2 id="latest-order" className="eyebrow">Latest order</h2>
      <p className="mt-2 text-lg">#{order.number} · {STAGE_LABELS[order.stage]}</p>
      <p className="mt-1 text-sm text-stone">Placed {formatDateTime(order.placedAt)} · {formatLkr(order.totalCents)}</p>
      <Link href={`/account/orders/${order.number}`} className="link-underline mt-3 inline-block text-sm">View order</Link>
    </section>
  );
}

export function OrdersTable({ orders }: { orders: readonly OrderSummaryView[] }) {
  return (
    <table className="w-full text-left text-sm">
      <caption className="sr-only">Your orders, newest first</caption>
      <thead className="border-b border-stone/40 text-xs uppercase tracking-[0.2em] text-stone">
        <tr><th scope="col" className="py-2">Order</th><th scope="col">Placed</th><th scope="col">Status</th><th scope="col" className="text-right">Total</th></tr>
      </thead>
      <tbody className="divide-y divide-line">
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
