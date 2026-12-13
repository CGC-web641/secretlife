import { CheckoutFlow } from "@/features/checkout";
import { catalogPages } from "@/server/http/catalog-pages";
import { loadCheckoutPage } from "@/server/http/checkout-page";
import { requireCustomerPage } from "@/server/http/next-customer";
import { createOrder, getQuote, validateCart } from "./actions";

/**
 * Checkout needs a signed-in customer with a confirmed email (prompt 03B): otherwise
 * /login?returnTo=/checkout or /verify-email. `createOrder` checks again.
 */
export default async function CheckoutPage() {
  await requireCustomerPage("/checkout", { verified: true });
  const { prefill, allowSample } = await loadCheckoutPage();
  const { addOns, delivery } = await catalogPages.storeOptions();
  return <CheckoutFlow options={{ addOns, delivery }} getQuote={getQuote} validateCart={validateCart} createOrder={createOrder} prefill={prefill} allowSample={allowSample} />;
}
