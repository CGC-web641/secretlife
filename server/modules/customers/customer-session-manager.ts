import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { Random } from "@/server/adapters/random";
import type { DbOrTx, Tx } from "@/server/db/client";
import type { CustomerId } from "@/server/domain/ids";
import type { RequestContext } from "@/server/domain/request-context";
import { Token } from "@/server/domain/token";
import { customerSessionExpiry, customerSessionNeedsTouch, isCustomerSessionLive } from "./domain/session-policy";
import type { CustomerRecord, CustomerRepository, CustomerSessionRecord, CustomerSessionRepository } from "./ports";

/** A live session together with its active customer. */
export interface LiveCustomerSession {
  readonly session: CustomerSessionRecord;
  readonly customer: CustomerRecord;
}

/** sha256 of a cookie value, or null when it is malformed (treated like an unknown session). */
export async function hashCustomerSessionToken(raw: string): Promise<string | null> {
  try {
    return await Token.parse(raw).hash();
  } catch {
    return null;
  }
}

/**
 * Creates, reads and revokes customer sessions. 14 days idle, 30 days absolute; the database
 * keeps only the sha256 of the cookie value. A new id is issued on every login, verification,
 * password change and email change (session fixation, ASVS 3.2.1).
 */
export class CustomerSessionManager {
  constructor(
    private readonly sessions: CustomerSessionRepository,
    private readonly customers: CustomerRepository,
    private readonly clock: Clock,
    private readonly random: Random,
  ) {}

  /** Starts a session and returns the raw token for the cookie. */
  async create(tx: Tx, rc: RequestContext, customerId: CustomerId): Promise<string> {
    const token = Token.generate(this.random);
    const now = this.clock.now();
    await this.sessions.insert(tx, {
      id: this.random.uuid(), idHash: await token.hash(), customerId,
      ip: rc.ip ?? null, userAgent: rc.userAgent ?? null, now, expiresAt: customerSessionExpiry(now),
    });
    return token.value;
  }

  /** The live session for a cookie value, or null. Touches `last_seen_at` at most every 5 minutes. */
  async read(db: DbOrTx, raw: string | undefined): Promise<LiveCustomerSession | null> {
    if (raw === undefined || raw === "") return null;
    const idHash = await hashCustomerSessionToken(raw);
    if (idHash === null) return null;
    const session = await this.sessions.findByIdHash(db, idHash);
    const now = this.clock.now();
    if (!session || !isCustomerSessionLive(session, now)) return null;
    const customer = await this.customers.findById(db, session.customerId);
    if (customer?.status !== "active") return null;
    if (customerSessionNeedsTouch(session, now)) await this.sessions.touch(db, session.id, now);
    return { session, customer };
  }

  async revoke(tx: Tx, session: CustomerSessionRecord): Promise<void> {
    await this.sessions.revoke(tx, session.customerId, session.id, this.clock.now());
  }

  /** Ends every session and starts a fresh one for this browser. */
  async replaceAll(tx: Tx, rc: RequestContext, customerId: CustomerId): Promise<string> {
    await this.sessions.revokeAllForCustomer(tx, customerId, this.clock.now());
    return this.create(tx, rc, customerId);
  }

  async revokeAll(tx: Tx, customerId: CustomerId): Promise<void> {
    await this.sessions.revokeAllForCustomer(tx, customerId, this.clock.now());
  }
}
