import "server-only";
import type { PayHereClient, PayHerePaymentRecord, PayHereRefundRequest } from "@/server/adapters/payhere/types";
import { InternalError, PaymentError } from "@/server/lib/errors";

/** In-memory PayHere for tests and local dev. Seed it with `addPayment`; make it fail with `failNext`. */
export class FakePayHereClient implements PayHereClient {
  private readonly payments: PayHerePaymentRecord[] = [];
  private failure: { readonly call: "retrieve" | "refund"; readonly error: Error } | null = null;
  readonly lookups: string[] = [];
  readonly refunds: PayHereRefundRequest[] = [];

  addPayment(record: PayHerePaymentRecord): void {
    this.payments.push(record);
  }

  /** The next `call` fails: `unavailable` as an outage, `declined` as PayHere refusing it. */
  failNext(call: "retrieve" | "refund", kind: "unavailable" | "declined" = "unavailable"): void {
    const error = kind === "declined" ? new PaymentError("PayHere declined the request.") : new InternalError("PayHere is unavailable");
    this.failure = { call, error };
  }

  async retrievePayments(orderId: string): Promise<readonly PayHerePaymentRecord[]> {
    this.throwIfFailing("retrieve");
    this.lookups.push(orderId);
    return this.payments.filter((payment) => payment.orderId === orderId);
  }

  async refund(request: PayHereRefundRequest): Promise<{ readonly reference: string }> {
    this.throwIfFailing("refund");
    this.refunds.push(request);
    return { reference: `fake-refund-${this.refunds.length}` };
  }

  private throwIfFailing(call: "retrieve" | "refund"): void {
    if (this.failure?.call !== call) return;
    const { error } = this.failure;
    this.failure = null;
    throw error;
  }
}
