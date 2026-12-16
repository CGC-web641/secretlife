import "server-only";
import { GoneError, NotFoundError } from "@/server/lib/errors";
import type { Container } from "@/server/container";
import type { CustomerProofDto } from "@/shared/schemas/proofs";
import { loadAsCustomer } from "./next-customer";

type Loaded<F extends (...args: never[]) => Promise<unknown>> = Awaited<ReturnType<F>>;

export interface OrderPortalData {
  readonly order: Loaded<Container["orders"]["customerOrders"]["getMyOrder"]>;
  readonly proof: CustomerProofDto | null;
  readonly refunds: Loaded<Container["payments"]["customerRefunds"]["forMyOrder"]>;
}

/**
 * `/account/orders/[number]` data for the signed-in customer: the order, its latest proof and its
 * refunds. Null when the order is missing or someone else's (the page answers 404 either way).
 */
export async function loadOrderPortal(number: string, returnTo = `/account/orders/${number}`): Promise<OrderPortalData | null> {
  return loadAsCustomer(returnTo, async (c, rc) => {
    try {
      const [order, proof, refunds] = await Promise.all([
        c.orders.customerOrders.getMyOrder(rc, number),
        c.proofs.decisions.currentForOrder(rc, number),
        c.payments.customerRefunds.forMyOrder(rc, number),
      ]);
      return { order, proof, refunds };
    } catch (error: unknown) {
      if (error instanceof NotFoundError) return null;
      throw error;
    }
  });
}

/** The proof a `/proof/[token]` link points to, for its owner. `gone` for their own expired link; null otherwise. */
export async function loadProofByToken(token: string): Promise<CustomerProofDto | "gone" | null> {
  return loadAsCustomer(`/proof/${token}`, async (c, rc) => {
    try {
      return await c.proofs.decisions.viewByToken(rc, token);
    } catch (error: unknown) {
      if (error instanceof GoneError) return "gone";
      if (error instanceof NotFoundError) return null;
      throw error;
    }
  });
}
