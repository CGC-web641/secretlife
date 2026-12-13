import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PaymentStatus } from "@/features/checkout";
import { loadCardOrderForCustomer } from "@/server/http/checkout-page";
import { retryPayment } from "../actions";

export const metadata: Metadata = { title: "Payment", robots: { index: false, follow: false }, referrer: "no-referrer" };

type Props = { searchParams: Promise<{ order?: string }> };

/**
 * PayHere's return_url (§9). The customer's session cookie (SameSite=Lax) survives PayHere's
 * redirect; another customer's order number is a 404. This page changes nothing: it shows the
 * status the notify handler recorded, and polls until it's known.
 */
export default async function PaymentCompletePage({ searchParams }: Props) {
  const number = String((await searchParams).order ?? "");
  const order = await loadCardOrderForCustomer(`/checkout/complete?order=${number}`, number);
  if (!order) notFound();
  return <PaymentStatus orderNumber={order.number} initial={{ paymentStatus: order.paymentStatus, stage: order.stage }} retryPayment={retryPayment} />;
}
