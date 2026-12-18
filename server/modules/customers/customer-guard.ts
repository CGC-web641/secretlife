import "server-only";
import type { CustomerId } from "@/server/domain/ids";
import type { RequestContext } from "@/server/domain/request-context";
import { ForbiddenError, UnauthorizedError } from "@/server/lib/errors";

export interface CustomerActor {
  readonly type: "customer";
  readonly id: CustomerId;
  readonly verified: boolean;
}

/**
 * Authorization for customer-owned data. Only a customer actor passes: staff, anonymous visitors
 * and system jobs are refused, so the two identities never mix (CLAUDE.md).
 */
export class CustomerGuard {
  /** @throws UnauthorizedError unless a customer is signed in. */
  requireCustomer(rc: RequestContext): CustomerActor {
    const { actor } = rc;
    if (actor.type !== "customer") throw new UnauthorizedError("Please log in to continue.");
    return actor;
  }

  /** @throws UnauthorizedError when signed out; ForbiddenError until the email is verified. */
  requireVerifiedCustomer(rc: RequestContext): CustomerActor {
    const actor = this.requireCustomer(rc);
    if (!actor.verified) throw new ForbiddenError("Please verify your email address first.");
    return actor;
  }
}
