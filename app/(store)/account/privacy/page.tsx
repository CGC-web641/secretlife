import type { Metadata } from "next";
import Link from "next/link";
import { DeleteAccountForm, ExportDataForm, MarketingConsentForm } from "@/features/customer-account";
import { shopWhatsappUrl } from "@/server/http/seo-pages";
import { loadAsCustomer } from "@/server/http/next-customer";
import { CURRENT_MARKETING_CONSENT } from "@/shared/legal/terms-versions";
import { deleteAccountAction, exportDataAction, setMarketingConsentAction } from "../actions";

export const metadata: Metadata = { title: "Privacy" };

export default async function PrivacyPage() {
  const profile = await loadAsCustomer("/account/privacy", (c, rc) => c.customers.account.getProfile(rc));
  return (
    <div className="space-y-10">
      <h1 className="h-display text-4xl">Privacy</h1>
      <p className="max-w-prose text-sm">How we use your data is explained in our <Link href="/pages/privacy" className="link-underline">Privacy Policy</Link>.</p>
      <section aria-labelledby="export-heading" className="max-w-md space-y-3">
        <h2 id="export-heading" className="eyebrow">Download my data</h2>
        <p className="text-sm text-stone">Your profile, addresses, consents and orders as a JSON file.</p>
        <ExportDataForm action={exportDataAction} />
      </section>
      <section aria-labelledby="marketing-heading" className="max-w-md space-y-3">
        <h2 id="marketing-heading" className="eyebrow">Marketing emails</h2>
        <MarketingConsentForm action={setMarketingConsentAction} consent={profile.marketingConsent} wording={CURRENT_MARKETING_CONSENT.text} />
      </section>
      <section aria-labelledby="delete-heading" className="max-w-md space-y-3">
        <h2 id="delete-heading" className="eyebrow">Delete my account</h2>
        <p className="text-sm text-stone">
          This removes your name, email, addresses and sessions, and schedules your photos for deletion. We keep order
          records for accounting, with your name and address removed. It can&apos;t be undone.
        </p>
        <DeleteAccountForm action={deleteAccountAction} whatsappUrl={await shopWhatsappUrl()} />
      </section>
    </div>
  );
}
