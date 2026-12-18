import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProofReview } from "@/features/proofs";
import { loadOrderPortal } from "@/server/http/order-portal";
import { requireCustomerPage } from "@/server/http/next-customer";
import { OrderNumberInput } from "@/server/modules/orders";
import { decideOrderProofAction } from "@/app/(store)/proof/actions";

export const metadata: Metadata = { title: "Design proof", robots: { index: false, follow: false } };

type Props = { params: Promise<{ number: string }> };

/** The order's latest proof, from the account area (the emailed link works too: `/proof/[token]`). */
export default async function OrderProofPage({ params }: Props) {
  const parsed = OrderNumberInput.safeParse({ number: (await params).number });
  if (!parsed.success) notFound();
  const number = parsed.data.number;
  await requireCustomerPage(`/account/orders/${number}/proof`);
  const data = await loadOrderPortal(number, `/account/orders/${number}/proof`);
  if (!data?.proof) notFound();
  return <ProofReview proof={data.proof} decide={decideOrderProofAction.bind(null, number)} orderHref={`/account/orders/${number}`} />;
}
