import type { Metadata } from "next";
import { isOrderStage, OrdersBoard, type OrderActionSet } from "@/features/orders";
import { loadAsAdmin, requireAdminPage } from "@/server/http/next-admin";
import type { OrderStage } from "@/shared/schemas/orders";
import {
  addOrderNoteAction, cancelOrderAction, exportOrdersAction, getMediaDownloadUrlAction, getOrderAction, listOrdersAction, orderPhotosAction,
  recordApprovalAction, recordChangesAction, refundAction, retryRetrievalAction, shipOrderAction, startDesignAction, toggleProductionCheckAction,
  verifyBankPaymentAction,
} from "./actions";

const PAYMENT_ACTIONS = { verifyBankPayment: verifyBankPaymentAction, refund: refundAction, retryRetrieval: retryRetrievalAction };

const ORDER_ACTIONS: OrderActionSet = {
  list: listOrdersAction, get: getOrderAction, startDesign: startDesignAction, recordChanges: recordChangesAction, recordApproval: recordApprovalAction,
  toggleCheck: toggleProductionCheckAction, ship: shipOrderAction, cancel: cancelOrderAction, addNote: addOrderNoteAction, photos: orderPhotosAction,
  mediaUrl: getMediaDownloadUrlAction, exportCsv: exportOrdersAction,
};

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
  return <OrdersBoard key={initialStage} initialStage={initialStage} initial={initial} actions={ORDER_ACTIONS} paymentActions={PAYMENT_ACTIONS} canExport={canExport} />;
}
