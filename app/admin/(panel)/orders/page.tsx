import type { Metadata } from "next";
import { OrdersBoard, STAGES, type OrderStage } from "@/features/orders";
import { requireAdminPage } from "@/server/http/next-admin";
import { confirmCodAction, markCodCollectedAction, refundAction, retryRetrievalAction, verifyBankPaymentAction } from "./actions";

const PAYMENT_ACTIONS = {
  confirmCod: confirmCodAction,
  markCodCollected: markCodCollectedAction,
  verifyBankPayment: verifyBankPaymentAction,
  refund: refundAction,
  retryRetrieval: retryRetrievalAction,
};

export const metadata: Metadata = { title: "Orders" };

type Props = { searchParams: Promise<{ stage?: string }> };

/** Reads ?stage= on the server (links from the overview pipeline) so the right tab is open on first paint. */
export default async function OrdersPage({ searchParams }: Props) {
  await requireAdminPage();
  const { stage } = await searchParams;
  const initial: OrderStage = STAGES.some((s) => s.id === stage) ? (stage as OrderStage) : "new";
  return <OrdersBoard key={initial} initialStage={initial} paymentActions={PAYMENT_ACTIONS} />;
}
