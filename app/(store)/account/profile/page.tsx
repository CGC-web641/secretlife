import type { Metadata } from "next";
import { EmailChangeForms, NameForm } from "@/features/customer-account";
import { loadAsCustomer } from "@/server/http/next-customer";
import { confirmEmailChangeAction, requestEmailChangeAction, updateNameAction } from "../actions";

export const metadata: Metadata = { title: "Profile" };

type Props = { searchParams: Promise<{ email?: string }> };

export default async function ProfilePage({ searchParams }: Props) {
  const changed = (await searchParams).email === "changed";
  const profile = await loadAsCustomer("/account/profile", (c, rc) => c.customers.account.getProfile(rc));
  return (
    <div className="space-y-10">
      <h1 className="h-display text-2xl">Profile</h1>
      <section aria-labelledby="name-heading" className="max-w-md space-y-4">
        <h2 id="name-heading" className="eyebrow">Name</h2>
        <NameForm action={updateNameAction} fullName={profile.fullName} />
      </section>
      <section aria-labelledby="email-heading" className="max-w-md space-y-4">
        <h2 id="email-heading" className="eyebrow">Email</h2>
        {changed && <p role="status" className="text-sm">Your email has been changed.</p>}
        <p className="text-sm">Signed in as <strong>{profile.email}</strong>.</p>
        <EmailChangeForms requestAction={requestEmailChangeAction} confirmAction={confirmEmailChangeAction} />
      </section>
    </div>
  );
}
