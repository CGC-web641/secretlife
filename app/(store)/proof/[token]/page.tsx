import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ProofReview } from "@/features/proofs";
import { requireCustomerPage } from "@/server/http/next-customer";
import { loadProofByToken } from "@/server/http/order-portal";
import { shopWhatsappUrl } from "@/server/http/seo-pages";
import { decideProofAction } from "../actions";

// Private: the link carries a secret. next.config.mjs also sends noindex, no-referrer and no-store.
export const metadata: Metadata = { title: "Your design proof | Secret Life", robots: { index: false, follow: false }, referrer: "no-referrer" };

type Props = { params: Promise<{ token: string }> };

/** A proof link (prompt 10): the owning customer must be signed in; anyone else gets a 404. */
export default async function ProofPage({ params }: Props) {
  const { token } = await params;
  await requireCustomerPage(`/proof/${token}`);
  const proof = await loadProofByToken(token);
  if (!proof) notFound();
  if (proof === "gone") {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="h-display text-4xl">This proof link has expired</h1>
        <p className="mt-4 text-sm text-stone">Proof links last 30 days. Message us and we&apos;ll send you a new one, or open the order from your account.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <a href={await shopWhatsappUrl()} className="btn-primary" target="_blank" rel="noopener noreferrer">Message us on WhatsApp</a>
          <Link href="/account/orders" className="btn-outline">My orders</Link>
        </div>
      </div>
    );
  }
  return (
    <div className="px-4 py-10 md:py-14">
      <ProofReview proof={proof} decide={decideProofAction.bind(null, token)} orderHref={`/account/orders/${proof.orderNumber}`} />
    </div>
  );
}
