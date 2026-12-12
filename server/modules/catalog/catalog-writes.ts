import "server-only";
import type { CacheInvalidation, CacheInvalidator } from "@/server/adapters/cache/types";
import type { Clock } from "@/server/adapters/clock";
import type { Random } from "@/server/adapters/random";
import type { Tx } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { RequestContext } from "@/server/domain/request-context";
import type { SlugEntity, SlugRedirectRepository, StaffGuard } from "./ports";

export interface CatalogWritesDeps {
  readonly tx: TransactionManager;
  readonly guard: StaffGuard;
  readonly cache: CacheInvalidator;
}

/**
 * The shape of every catalogue write: owner check first, one transaction (the change and its
 * audit row together), then the public cache purge once the transaction has committed.
 */
export class CatalogWrites {
  constructor(private readonly d: CatalogWritesDeps) {}

  /** @throws UnauthorizedError (no staff session), ForbiddenError (designer). */
  async run<T>(rc: RequestContext, work: (tx: Tx) => Promise<{ readonly result: T; readonly change: CacheInvalidation }>): Promise<T> {
    await this.d.guard.requireRole(rc, "owner");
    const { result, change } = await this.d.tx.run(work);
    this.d.cache.invalidate(change);
    return result;
  }

  /** Admin reads: owners and designers (designers see the lists, read-only). */
  async requireReader(rc: RequestContext): Promise<void> {
    await this.d.guard.requireRole(rc, "owner", "designer");
  }
}

/**
 * Keeps old URLs working after a slug change: one redirect per old slug, always pointing straight
 * at the current slug (chains collapse to one hop).
 */
export class SlugHistory {
  constructor(private readonly d: { readonly redirects: SlugRedirectRepository; readonly random: Random; readonly clock: Clock }) {}

  /**
   * Records `from → to`. Only live pages (active products, visible categories) get a redirect;
   * a slug that becomes live again stops redirecting. Returns whether a redirect was created.
   */
  async move(tx: Tx, entity: SlugEntity, change: { readonly from: string; readonly to: string; readonly live: boolean }): Promise<boolean> {
    if (change.from === change.to) return false;
    await this.d.redirects.deleteFrom(tx, entity, change.to);
    if (!change.live) return false;
    await this.d.redirects.retarget(tx, entity, change.from, change.to);
    await this.d.redirects.upsert(tx, { id: this.d.random.uuid(), entity, oldSlug: change.from, newSlug: change.to, now: this.d.clock.now() });
    return true;
  }
}
