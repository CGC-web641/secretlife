import type { PayHerePaymentRecord } from "@/server/adapters/payhere/types";

const STATUS: Record<PayHerePaymentRecord["status"], string> = {
  success: "RECEIVED", chargedback: "CHARGEBACKED", refunded: "REFUNDED", pending: "PENDING", failed: "FAILED", cancelled: "CANCELLED",
};

/**
 * A local stand-in for PayHere's Merchant API (OAuth token, Retrieval, Refund), shaped like the
 * documented responses, for testing HttpPayHereClient without the network.
 */
export class PayHereEmulator {
  readonly payments: PayHerePaymentRecord[] = [];
  readonly requests: { readonly method: string; readonly url: string; readonly headers: Headers; readonly body: string }[] = [];
  tokensIssued = 0;
  declineNextRefund = false;
  /** Replaces the next response (status, body). */
  nextResponse: { readonly status: number; readonly body: unknown } | null = null;

  readonly fetch: typeof fetch = async (input, init) => {
    const url = String(input);
    const headers = new Headers(init?.headers);
    const body = typeof init?.body === "string" ? init.body : "";
    this.requests.push({ method: init?.method ?? "GET", url, headers, body });
    if (this.nextResponse) {
      const { status, body: next } = this.nextResponse;
      this.nextResponse = null;
      return Response.json(next, { status });
    }
    return this.route(url, headers, body);
  };

  private route(url: string, headers: Headers, body: string): Response {
    const { pathname, searchParams } = new URL(url);
    if (pathname === "/merchant/v1/oauth/token") {
      this.tokensIssued += 1;
      return Response.json({ access_token: `token-${this.tokensIssued}`, token_type: "bearer", expires_in: 599, scope: "SANDBOX" });
    }
    if (!headers.get("authorization")?.startsWith("Bearer token-")) return Response.json({ error: "invalid_token" }, { status: 401 });
    if (pathname === "/merchant/v1/payment/search") return this.search(searchParams.get("order_id") ?? "");
    if (pathname === "/merchant/v1/payment/refund") return this.refund(body);
    return new Response("not found", { status: 404 });
  }

  private search(orderId: string): Response {
    const found = this.payments.filter((p) => p.orderId === orderId);
    if (found.length === 0) return Response.json({ status: -1, msg: "No payments found", data: null });
    return Response.json({
      status: 1, msg: "Payments with order_id:" + orderId,
      data: found.map((p) => ({ payment_id: Number(p.paymentId), order_id: p.orderId, status: STATUS[p.status], currency: p.currency, amount: p.amountCents / 100, description: "Order" })),
    });
  }

  private refund(body: string): Response {
    if (this.declineNextRefund) {
      this.declineNextRefund = false;
      return Response.json({ status: -1, msg: "Error processing refund", data: null });
    }
    const request = JSON.parse(body) as { payment_id?: string };
    if (!this.payments.some((p) => p.paymentId === request.payment_id)) return Response.json({ status: -1, msg: "Error processing refund", data: null });
    return Response.json({ status: 1, msg: "Successfully processed the refund", data: 560034010257 });
  }
}
