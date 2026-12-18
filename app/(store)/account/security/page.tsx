import type { Metadata } from "next";
import { ChangePasswordForm, SessionsList } from "@/features/customer-account";
import { loadAsCustomer } from "@/server/http/next-customer";
import { changePasswordAction, customerLogoutAllAction, revokeCustomerSessionAction } from "../actions";

export const metadata: Metadata = { title: "Security" };

export default async function SecurityPage() {
  const sessions = await loadAsCustomer("/account/security", (c, rc, raw) => c.customers.sessions.listSessions(rc, raw));
  return (
    <div className="space-y-10">
      <h1 className="h-display text-2xl">Security</h1>
      <section aria-labelledby="password-heading" className="max-w-md space-y-4">
        <h2 id="password-heading" className="eyebrow">Change password</h2>
        <ChangePasswordForm action={changePasswordAction} />
      </section>
      <section aria-labelledby="sessions-heading" className="space-y-4">
        <h2 id="sessions-heading" className="eyebrow">Where you&apos;re signed in</h2>
        <SessionsList sessions={sessions} revokeAction={revokeCustomerSessionAction} logoutAllAction={customerLogoutAllAction} />
      </section>
    </div>
  );
}
