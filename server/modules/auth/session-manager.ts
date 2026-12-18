import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { Random } from "@/server/adapters/random";
import type { DbOrTx, Tx } from "@/server/db/client";
import type { AdminUserId } from "@/server/domain/ids";
import type { RequestContext } from "@/server/domain/request-context";
import { Token } from "@/server/domain/token";
import { isSessionLive, needsTouch, sessionExpiry } from "./domain/session-policy";
import type { AdminSessionRecord, AdminSessionRepository, AdminUserRecord, AdminUserRepository } from "./ports";

/** A live session together with its (active) staff member. */
export interface LiveSession {
  readonly session: AdminSessionRecord;
  readonly user: AdminUserRecord;
}

/** The raw cookie value, shown to the browser once. Only its sha256 is stored. */
export type SessionToken = string;

/** sha256 of a cookie value, or null when it is malformed (treated like an unknown session). */
export async function hashSessionToken(raw: string): Promise<string | null> {
  try {
    return await Token.parse(raw).hash();
  } catch {
    return null;
  }
}

/**
 * Creates, reads, rotates and revokes staff sessions (prompt 03 `session.ts`).
 * Lifetimes: 30 min idle, 8 h absolute, 15 min for a password-only (pre-MFA) session.
 */
export class AdminSessionManager {
  constructor(
    private readonly sessions: AdminSessionRepository,
    private readonly users: AdminUserRepository,
    private readonly clock: Clock,
    private readonly random: Random,
  ) {}

  /** Starts a session and returns the raw token for the cookie. */
  async create(tx: Tx, rc: RequestContext, userId: AdminUserId, mfaVerified: boolean): Promise<SessionToken> {
    const token = Token.generate(this.random);
    const now = this.clock.now();
    await this.sessions.insert(tx, {
      id: this.random.uuid(), idHash: await token.hash(), userId, mfaVerified,
      ip: rc.ip ?? null, userAgent: rc.userAgent ?? null, now, expiresAt: sessionExpiry(now, mfaVerified),
    });
    return token.value;
  }

  /**
   * The live session for a cookie value, or null (unknown, malformed, revoked, expired, or the
   * staff member is no longer active). Updates `last_seen_at` at most once a minute.
   */
  async read(db: DbOrTx, raw: string | undefined): Promise<LiveSession | null> {
    if (raw === undefined || raw === "") return null;
    const idHash = await hashSessionToken(raw);
    if (idHash === null) return null;
    const session = await this.sessions.findByIdHash(db, idHash);
    const now = this.clock.now();
    if (!session || !isSessionLive(session, now)) return null;
    const user = await this.users.findById(db, session.userId);
    if (user?.status !== "active") return null;
    if (needsTouch(session, now)) await this.sessions.touch(db, session.id, now);
    return { session, user };
  }

  /** Replaces a session with a new id (after MFA). The old cookie stops working. */
  async rotate(tx: Tx, rc: RequestContext, current: AdminSessionRecord, mfaVerified: boolean): Promise<SessionToken> {
    await this.sessions.revoke(tx, current.userId, current.id, this.clock.now());
    return this.create(tx, rc, current.userId, mfaVerified);
  }

  async revoke(tx: Tx, session: AdminSessionRecord): Promise<void> {
    await this.sessions.revoke(tx, session.userId, session.id, this.clock.now());
  }

  async revokeAllForUser(tx: Tx, userId: AdminUserId): Promise<void> {
    await this.sessions.revokeAllForUser(tx, userId, this.clock.now());
  }
}
