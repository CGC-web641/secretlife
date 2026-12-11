import { CheckoutFlow } from "@/features/checkout";
import { requireCustomerPage } from "@/server/http/next-customer";

/**
 * Checkout needs a signed-in customer with a confirmed email (prompt 03B): otherwise
 * /login?returnTo=/checkout or /verify-email. The order service (prompt 07) checks again.
 */
export default async function CheckoutPage() {
  await requireCustomerPage("/checkout", { verified: true });
  return <CheckoutFlow />;
}
