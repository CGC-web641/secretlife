import "server-only";
import { NotFoundError } from "@/server/lib/errors";
import type { CustomerOrderStatusDto, PaymentMethod } from "@/shared/schemas/checkout";
import { loadAsCustomer, requireCustomerPage } from "./next-customer";

export interface CheckoutPageData {
  readonly prefill: {
    readonly email: string;
    readonly contactName: string;
    readonly phone: string;
    readonly address: { readonly line1: string; readonly line2: string | null; readonly city: string; readonly district: string; readonly postalCode: string | null } | null;
  };
  /** The demo cart is for development only. */
  readonly allowSample: boolean;
  /** What the shop accepts right now (card is off while PAYHERE_MODE=disabled). */
  readonly paymentMethods: readonly PaymentMethod[];
}

/**
 * `/checkout` data for a signed-in, verified customer (otherwise a redirect to log in or verify):
 * the account's name and email, the default address and the phone from the last order.
 */
export async function loadCheckoutPage(): Promise<CheckoutPageData> {
  await requireCustomerPage("/checkout", { verified: true });
  return loadAsCustomer("/checkout", async (c, rc) => {
    const [profile, addresses, phone, paymentMethods] = await Promise.all([
      c.customers.account.getProfile(rc),
      c.customers.addresses.listAddresses(rc),
      c.checkout.status.lastPhone(rc),
      c.checkout.orders.paymentMethods(rc),
    ]);
    const address = addresses.find((a) => a.isDefault) ?? addresses[0] ?? null;
    return {
      prefill: {
        email: profile.email,
        contactName: address?.recipientName ?? profile.fullName,
        phone: phone ? `0${phone.slice(3)}` : "",
        address: address && { line1: address.line1, line2: address.line2, city: address.city, district: address.district, postalCode: address.postalCode },
      },
      allowSample: c.env.APP_ENV !== "production",
      paymentMethods,
    };
  });
}

/** One of the signed-in customer's orders for the success and return pages, or null (another customer's, or none). */
export async function loadOrderForCustomer(returnTo: string, number: string): Promise<CustomerOrderStatusDto | null> {
  return loadAsCustomer(returnTo, (c, rc) =>
    c.checkout.status.getOrderForCustomer(rc, number).catch((error: unknown) => {
      if (error instanceof NotFoundError) return null;
      throw error;
    }));
}

/** The customer's own card order (return and cancel pages), or null for anything else, including a malformed number. */
export async function loadCardOrderForCustomer(returnTo: string, number: string): Promise<CustomerOrderStatusDto | null> {
  if (!/^SL[0-9]{1,10}$/.test(number)) return null;
  const order = await loadOrderForCustomer(returnTo, number);
  return order?.paymentMethod === "card" ? order : null;
}
