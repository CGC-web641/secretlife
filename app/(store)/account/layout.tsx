import type { Metadata } from "next";
import { AccountNav } from "@/features/customer-account";
import { requireCustomerPage } from "@/server/http/next-customer";
import { customerLogoutAction } from "../(customer-auth)/actions";

// Private: never indexed. The pages read the session cookie, so Next renders them per request
// with `Cache-Control: private, no-cache, no-store` (also set in next.config.mjs for /account).
export const metadata: Metadata = { title: { template: "%s | My account | Secret Life", default: "My account | Secret Life" }, robots: { index: false, follow: false } };

/** Convenience redirect to /login only: every page and service checks the customer again. */
export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  await requireCustomerPage("/account");
  return (
    <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 md:grid-cols-[12rem_1fr] md:px-8 md:py-14">
      <AccountNav logoutAction={customerLogoutAction} />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
