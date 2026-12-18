"use client";
import { OrdersBoard, type OrdersBoardProps } from "@/features/orders";
import { ProofHistory } from "./ProofHistory";
import { SendProof, type StaffProofActions } from "./SendProof";

/**
 * The staff orders board with proofs plugged in: "Upload & send proof" for orders in design and
 * the version history in every open order. Lives on the client so the slots can be functions.
 */
export function OrdersBoardWithProofs({ proofActions, ...board }: Omit<OrdersBoardProps, "sendProof" | "orderExtras"> & { readonly proofActions: StaffProofActions }) {
  return (
    <OrdersBoard
      {...board}
      sendProof={(order, onSent) => (
        <SendProof order={{ id: order.id, number: order.number, customerName: order.customerName, proofChannel: order.proofChannel }} actions={proofActions}
          onSent={(sent) => onSent({ orderId: sent.orderId, number: sent.number, stage: sent.stage })} />
      )}
      orderExtras={(order) => <ProofHistory key={`${order.id}-${order.stage}`} orderId={order.id} actions={proofActions} />}
    />
  );
}
