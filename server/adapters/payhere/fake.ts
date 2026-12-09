import "server-only";
import type { PayHereClient, PayHerePaymentRecord } from "@/server/adapters/payhere/types";

/** In-memory PayHere for tests and local dev. Seed it with `addPayment`. */
export class FakePayHereClient implements PayHereClient {
  private readonly payments: PayHerePaymentRecord[] = [];
  readonly lookups: string[] = [];

  addPayment(record: PayHerePaymentRecord): void {
    this.payments.push(record);
  }

  async retrievePayments(orderId: string): Promise<readonly PayHerePaymentRecord[]> {
    this.lookups.push(orderId);
    return this.payments.filter((payment) => payment.orderId === orderId);
  }
}
