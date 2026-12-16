import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Receipt } from "@/features/customer-account";
import { loadOrderPortal } from "@/server/http/order-portal";
import { requireCustomerPage } from "@/server/http/next-customer";
import { OrderNumberInput } from "@/server/modules/orders";
import { SITE_URL } from "@/lib/site";

export const metadata: Metadata = { title: "Receipt", robots: { index: false, follow: false } };

type Props = { params: Promise<{ number: string }> };

/** A printable receipt for the customer's own order (save as PDF from the print dialog). */
export default async function ReceiptPage({ params }: Props) {
  const parsed = OrderNumberInput.safeParse({ number: (await params).number });
  if (!parsed.success) notFound();
  await requireCustomerPage(`/account/orders/${parsed.data.number}/receipt`);
  const data = await loadOrderPortal(parsed.data.number, `/account/orders/${parsed.data.number}/receipt`);
  if (!data) notFound();
  return <Receipt order={data.order} refunds={data.refunds} seller={{ name: "Secret Life", url: SITE_URL }} />;
}
