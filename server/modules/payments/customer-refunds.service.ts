import "server-only";
import type { DbOrTx } from "@/server/db/client";
import type { RequestContext } from "@/server/domain/request-context";
import { NotFoundError } from "@/server/lib/errors";
import type { PaymentCustomerGuard, PaymentOrderStore, PaymentRepository } from "./ports";

export interface CustomerRefundsDto {
  readonly refundedCents: number;
  readonly refunds: readonly { readonly amountCents: number; readonly at: string }[];
}

export interface CustomerRefundsDeps {
  readonly db: DbOrTx;
  readonly orders: PaymentOrderStore;
  readonly payments: PaymentRepository;
  readonly customers: PaymentCustomerGuard;
}

/** Refunds on the customer's own order, for the order page (prompt 10). */
export class CustomerRefundsService {
  constructor(private readonly d: CustomerRefundsDeps) {}

  /**
   * Completed refunds of one of the signed-in customer's orders.
   * @throws UnauthorizedError, NotFoundError (not this customer's order).
   */
  async forMyOrder(rc: RequestContext, orderNumber: string): Promise<CustomerRefundsDto> {
    const customer = this.d.customers.requireCustomer(rc);
    const order = await this.d.orders.findByNumberForCustomer(this.d.db, customer.id, orderNumber);
    if (!order) throw new NotFoundError();
    const refunds = await this.d.payments.succeededRefunds(this.d.db, order.id);
    return { refundedCents: refunds.reduce((sum, r) => sum + r.amountCents, 0), refunds: refunds.map((r) => ({ amountCents: r.amountCents, at: r.at.toISOString() })) };
  }
}
