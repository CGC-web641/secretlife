import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BankSlipUpload } from "@/features/checkout";
import { OrderDetail } from "@/features/customer-account";
import { loadOrderForCustomer } from "@/server/http/checkout-page";
import { loadAsCustomer } from "@/server/http/next-customer";
import { NotFoundError } from "@/server/lib/errors";
import { OrderNumberInput } from "@/server/modules/orders";
import { WHATSAPP_URL } from "@/lib/site";
import { submitBankSlipAction } from "@/app/(store)/account/actions";

export const metadata: Metadata = { title: "Order details" };

type Props = { params: Promise<{ number: string }> };

/** Scoped to the signed-in customer: someone else's order number is a 404, like a missing one. */
export default async function MyOrderPage({ params }: Props) {
  const parsed = OrderNumberInput.safeParse({ number: (await params).number });
  if (!parsed.success) notFound();
  const order = await loadAsCustomer(`/account/orders/${parsed.data.number}`, (c, rc) =>
    c.orders.customerOrders.getMyOrder(rc, parsed.data.number).catch((error: unknown) => {
      if (error instanceof NotFoundError) return null;
      throw error;
    }));
  if (!order) notFound();
  // Bank transfers: the owner uploads the slip here while the order is unpaid (prompt 08).
  const slipOrderId = order.paymentMethod === "bank" ? (await loadOrderForCustomer(`/account/orders/${order.number}`, order.number))?.slipOrderId ?? null : null;
  return (
    <div className="space-y-6">
      <Link href="/account/orders" className="text-xs uppercase tracking-[0.2em] text-neutral-700 hover:text-ink">← My orders</Link>
      <h1 className="h-display text-2xl">Order #{order.number}</h1>
      {slipOrderId && <BankSlipUpload orderNumber={order.number} orderId={slipOrderId} submitSlip={submitBankSlipAction} />}
      <OrderDetail order={order} whatsappUrl={WHATSAPP_URL} />
    </div>
  );
}
