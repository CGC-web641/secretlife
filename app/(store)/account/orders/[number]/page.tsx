import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BankSlipUpload } from "@/features/checkout";
import { OrderDetail, needsBankSlip } from "@/features/customer-account";
import { loadOrderForCustomer } from "@/server/http/checkout-page";
import { loadOrderPortal } from "@/server/http/order-portal";
import { requireCustomerPage } from "@/server/http/next-customer";
import { OrderNumberInput } from "@/server/modules/orders";
import { shopWhatsappUrl } from "@/server/http/seo-pages";
import { submitBankSlipAction } from "@/app/(store)/account/actions";

export const metadata: Metadata = { title: "Order details", robots: { index: false, follow: false } };

type Props = { params: Promise<{ number: string }> };

/** The order portal (prompt 10). Scoped to the signed-in customer: someone else's order number is a 404, like a missing one. */
export default async function MyOrderPage({ params }: Props) {
  const parsed = OrderNumberInput.safeParse({ number: (await params).number });
  if (!parsed.success) notFound();
  await requireCustomerPage(`/account/orders/${parsed.data.number}`);
  const data = await loadOrderPortal(parsed.data.number);
  if (!data) notFound();
  const { order, proof, refunds } = data;
  // Bank transfers: the owner uploads the slip here while the order is unpaid (prompt 08).
  const slipOrderId = needsBankSlip(order)
    ? (await loadOrderForCustomer(`/account/orders/${order.number}`, order.number))?.slipOrderId ?? null
    : null;
  return (
    <div className="space-y-6">
      <Link href="/account/orders" className="text-xs uppercase tracking-[0.2em] text-stone hover:text-ink">← My orders</Link>
      <h1 className="h-display text-4xl">Order #{order.number}</h1>
      {slipOrderId && <BankSlipUpload orderNumber={order.number} orderId={slipOrderId} submitSlip={submitBankSlipAction} />}
      <OrderDetail
        order={order}
        whatsappUrl={await shopWhatsappUrl()}
        proof={proof && { href: `/account/orders/${order.number}/proof`, waiting: proof.canDecide, version: proof.version }}
        refunds={refunds}
        receiptHref={`/account/orders/${order.number}/receipt`}
      />
    </div>
  );
}
