import { notFound } from "next/navigation";
import { CheckoutFlow, PaymentStatus } from "@/features/checkout";
import { catalogPages } from "@/server/http/catalog-pages";
import { loadCardOrderForCustomer, loadCheckoutPage } from "@/server/http/checkout-page";
import { requireCustomerPage } from "@/server/http/next-customer";
import { createOrder, getQuote, retryPayment, validateCart } from "./actions";

type Props = { searchParams: Promise<{ resume?: string }> };

/**
 * Checkout needs a signed-in customer with a confirmed email (prompt 03B): otherwise
 * /login?returnTo=/checkout or /verify-email. `createOrder` checks again.
 * `?resume=<number>` is PayHere's cancel_url: the customer's own card order, with a retry once
 * PayHere reports the payment failed or cancelled (prompt 08).
 */
export default async function CheckoutPage({ searchParams }: Props) {
  await requireCustomerPage("/checkout", { verified: true });
  const { resume } = await searchParams;
  if (resume !== undefined) {
    const order = await loadCardOrderForCustomer(`/checkout?resume=${resume}`, resume);
    if (!order) notFound();
    return <PaymentStatus orderNumber={order.number} initial={{ paymentStatus: order.paymentStatus, stage: order.stage }} retryPayment={retryPayment} variant="cancelled" />;
  }
  const { prefill, allowSample, paymentMethods } = await loadCheckoutPage();
  const { addOns, delivery } = await catalogPages.storeOptions();
  return <CheckoutFlow options={{ addOns, delivery }} getQuote={getQuote} validateCart={validateCart} createOrder={createOrder} prefill={prefill} allowSample={allowSample} paymentMethods={paymentMethods} />;
}
