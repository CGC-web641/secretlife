import type { Metadata } from "next";
import { isOrderStage, type OrderActionSet } from "@/features/orders";
import { OrdersBoardWithProofs } from "@/features/proofs";
import { loadAsAdmin, requireAdminPage } from "@/server/http/next-admin";
import type { OrderStage } from "@/shared/schemas/orders";
import {
  addOrderNoteAction, cancelOrderAction, exportOrdersAction, getMediaDownloadUrlAction, getOrderAction, listOrdersAction, orderPhotosAction,
  listProofsAction, markOrderReadyAction, recordApprovalAction, recordChangesAction, refundAction, retryRetrievalAction, sendProofAction, shipOrderAction, startDesignAction,
  toggleProductionCheckAction, verifyBankPaymentAction,
} from "./actions";

const PAYMENT_ACTIONS = { verifyBankPayment: verifyBankPaymentAction, refund: refundAction, retryRetrieval: retryRetrievalAction };

const ORDER_ACTIONS: OrderActionSet = {
  list: listOrdersAction, get: getOrderAction, startDesign: startDesignAction, recordChanges: recordChangesAction, recordApproval: recordApprovalAction,
  toggleCheck: toggleProductionCheckAction, markReady: markOrderReadyAction, ship: shipOrderAction, cancel: cancelOrderAction, addNote: addOrderNoteAction, photos: orderPhotosAction,
  mediaUrl: getMediaDownloadUrlAction, exportCsv: exportOrdersAction,
};

const PROOF_ACTIONS = { send: sendProofAction, list: listProofsAction };

export const metadata: Metadata = { title: "Orders" };

type Props = { searchParams: Promise<{ stage?: string }> };

/** Reads ?stage= on the server (links from the overview pipeline) so the right tab is open on first paint. */
export default async function OrdersPage({ searchParams }: Props) {
  await requireAdminPage();
  const { stage } = await searchParams;
  const initialStage: OrderStage = isOrderStage(stage) ? stage : "new";
  const { initial, canExport } = await loadAsAdmin(async (c, rc) => ({
    initial: await c.orders.query.list(rc, { stage: initialStage }),
    canExport: rc.actor.type === "admin" && rc.actor.role === "owner",
  }));
  return <OrdersBoardWithProofs key={initialStage} initialStage={initialStage} initial={initial} actions={ORDER_ACTIONS} paymentActions={PAYMENT_ACTIONS} proofActions={PROOF_ACTIONS} canExport={canExport} />;
}
