import type { Metadata } from "next";
import { NewsletterLink } from "@/features/newsletter";
import { unsubscribeAction } from "@/app/(store)/newsletter/actions";

// Private: the link carries a signed token. next.config.mjs also sends noindex, no-referrer and no-store.
export const metadata: Metadata = { title: "Unsubscribe | Secret Life", robots: { index: false, follow: false }, referrer: "no-referrer" };

/** A button, not an automatic change: mail scanners open every link in an email. */
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <NewsletterLink
      heading="Stop our marketing emails?"
      text="You won't get special offers or new arrivals by email any more. Emails about your orders still arrive."
      button="Unsubscribe"
      done="You're unsubscribed. We won't send you marketing emails any more."
      action={unsubscribeAction.bind(null, token)}
    />
  );
}
