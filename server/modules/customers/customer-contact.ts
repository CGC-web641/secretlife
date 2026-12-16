import "server-only";
import type { DbOrTx } from "@/server/db/client";
import type { CustomerId } from "@/server/domain/ids";
import type { CustomerRepository } from "./ports";

/** The notifications module's `NotificationCustomers` port. A deleted account gets no email. */
export class CustomerContactReader {
  constructor(private readonly customers: CustomerRepository) {}

  async contact(db: DbOrTx, customerId: string): Promise<{ readonly email: string; readonly fullName: string } | null> {
    const customer = await this.customers.findById(db, customerId as CustomerId);
    return customer && customer.status !== "deleted" ? { email: customer.email, fullName: customer.fullName } : null;
  }
}
