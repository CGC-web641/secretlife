import type { Metadata } from "next";
import { NewsletterLink } from "@/features/newsletter";
import { confirmSubscriptionAction } from "@/app/(store)/newsletter/actions";

// Private: the link carries a signed token. next.config.mjs also sends noindex, no-referrer and no-store.
export const metadata: Metadata = { title: "Confirm your subscription | Secret Life", robots: { index: false, follow: false }, referrer: "no-referrer" };

/** A button, not an automatic change: mail scanners open every link in an email. */
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <NewsletterLink
      heading="One more step"
      text="Confirm your email address to get our special offers and new arrivals. You can unsubscribe at any time."
      button="Confirm my subscription"
      done="You're on the list. Thank you!"
      action={confirmSubscriptionAction.bind(null, token)}
    />
  );
}
