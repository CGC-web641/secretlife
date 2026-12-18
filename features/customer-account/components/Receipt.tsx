import { formatDateTime } from "@/lib/format";
import { formatLkr } from "@/shared/format";
import type { OrderDetailView, RefundsView } from "./OrderDetail";
import { PAYMENT_LABELS } from "./Orders";
import { PrintButton } from "./PrintButton";

/** A printable receipt for one order ("Save as PDF" from the print dialog). */
export function Receipt({ order, refunds, seller }: { order: OrderDetailView; refunds: RefundsView; seller: { readonly name: string; readonly url: string } }) {
  return (
    <article className="mx-auto max-w-2xl space-y-6 bg-white p-6 text-sm print:p-0">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="h-display text-2xl">Receipt</h1>
          <p className="text-neutral-700">{seller.name} · {seller.url}</p>
        </div>
        <PrintButton />
      </header>
      <dl className="grid grid-cols-[140px_1fr] gap-y-1">
        <dt className="text-neutral-600">Order</dt><dd>#{order.number}</dd>
        <dt className="text-neutral-600">Placed</dt><dd>{formatDateTime(order.placedAt)}</dd>
        <dt className="text-neutral-600">Payment</dt><dd>{PAYMENT_LABELS[order.paymentMethod]} · {order.paymentStatus.replaceAll("_", " ")}</dd>
        <dt className="text-neutral-600">Deliver to</dt><dd>{order.delivery.name}, {order.delivery.city}, {order.delivery.district}</dd>
      </dl>
      <table className="w-full text-left">
        <caption className="sr-only">Items</caption>
        <thead className="border-b border-neutral-300 text-xs uppercase tracking-[0.2em] text-neutral-600">
          <tr><th scope="col" className="py-2">Item</th><th scope="col" className="text-right">Qty</th><th scope="col" className="text-right">Price</th><th scope="col" className="text-right">Amount</th></tr>
        </thead>
        <tbody className="divide-y divide-neutral-200">
          {order.items.map((item, i) => (
            <tr key={`${item.productName}-${i}`}>
              <td className="py-2">{item.productName} <span className="text-neutral-600">({item.sizeLabel}{item.colourName && `, ${item.colourName}`})</span></td>
              <td className="text-right">{item.qty}</td>
              <td className="text-right">{formatLkr(item.unitPriceCents)}</td>
              <td className="text-right">{formatLkr(item.unitPriceCents * item.qty)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="ml-auto max-w-xs space-y-1">
        <div className="flex justify-between"><dt>Subtotal</dt><dd>{formatLkr(order.payment.subtotalCents)}</dd></div>
        {order.payment.addonsCents > 0 && <div className="flex justify-between"><dt>Add-ons</dt><dd>{formatLkr(order.payment.addonsCents)}</dd></div>}
        <div className="flex justify-between"><dt>Delivery</dt><dd>{formatLkr(order.payment.shippingCents)}</dd></div>
        {order.payment.discountCents > 0 && <div className="flex justify-between"><dt>Discount</dt><dd>{formatLkr(-order.payment.discountCents)}</dd></div>}
        <div className="flex justify-between border-t border-neutral-300 pt-1 font-medium"><dt>Total (LKR)</dt><dd>{formatLkr(order.payment.totalCents)}</dd></div>
        {refunds.refundedCents > 0 && <div className="flex justify-between"><dt>Refunded</dt><dd>{formatLkr(-refunds.refundedCents)}</dd></div>}
      </dl>
      {/* TODO(client): if the business registers for VAT, show "inclusive of VAT" and the VAT number here. */}
      <p className="text-xs text-neutral-600">Prices are in Sri Lankan rupees and final. Personalised items can&apos;t be returned for a change of mind; damaged or faulty items are always put right.</p>
    </article>
  );
}
