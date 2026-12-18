import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { EmailAdapter } from "@/server/adapters/email/types";
import type { Random } from "@/server/adapters/random";
import { enforceRateLimit, type RateLimiter } from "@/server/adapters/rate-limit/types";
import type { SecurityCounters } from "@/server/adapters/security-counters/buffer";
import type { DbOrTx, Tx } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { CustomerId } from "@/server/domain/ids";
import type { RequestContext } from "@/server/domain/request-context";
import { RateLimitedError, ValidationError } from "@/server/lib/errors";
import type { Hmac } from "@/server/lib/hmac";
import {
  attemptsLeftAfterWrong,
  checkOtp,
  generateOtpCode,
  hashOtpCode,
  normalizeOtpCode,
  OTP_MAX_ATTEMPTS,
  OTP_RESEND_COOLDOWN_MS,
  OTP_TTL_MS,
  type OtpPurpose,
} from "./domain/otp";
import { otpEmail } from "@/server/modules/notifications";
import type { OtpRecord, OtpRepository } from "./ports";

/** Prompt 03B send limits (plus the 60 s cooldown) and a per-IP cap on guesses across emails. */
export const OTP_LIMITS = {
  sendPerEmail: { limit: 5, windowSeconds: 60 * 60 },
  sendPerIp: { limit: 20, windowSeconds: 60 * 60 },
  verifyPerIp: { limit: 50, windowSeconds: 60 * 60 },
} as const;

export const OTP_EXPIRED_MESSAGE = "This code has expired. Send a new one.";

function expired(): ValidationError {
  return new ValidationError(OTP_EXPIRED_MESSAGE, { code: [OTP_EXPIRED_MESSAGE] });
}

function wrong(left: number): ValidationError {
  const message = left === 0
    ? "That code isn't right. Send a new one."
    : `That code isn't right. ${left} ${left === 1 ? "attempt" : "attempts"} left.`;
  return new ValidationError(message, { code: [message] });
}

export interface OtpRequest {
  readonly email: string;
  readonly purpose: OtpPurpose;
  readonly customerId: CustomerId | null;
}

export interface OtpDeps {
  readonly db: DbOrTx;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly random: Random;
  readonly rateLimiter: RateLimiter;
  readonly email: EmailAdapter;
  readonly hmac: Hmac;
  readonly otps: OtpRepository;
  /** Counts codes sent, for the OTP-spike alert (guide §10.5). */
  readonly securityCounters: SecurityCounters;
}

/**
 * Email one-time codes (prompt 03B): 6 digits from the CSPRNG, stored only as an HMAC, valid for
 * 10 minutes and 5 attempts. Issuing a code makes older ones for the same email and purpose
 * useless, because only the newest is ever checked.
 */
export class OtpService {
  constructor(private readonly d: OtpDeps) {}

  /**
   * Stores a new code and emails it straight away (the customer is waiting).
   * @throws RateLimitedError within 60 s of the last code, or over the hourly caps.
   */
  async issue(rc: RequestContext, request: OtpRequest): Promise<void> {
    const now = this.d.clock.now();
    const latest = await this.d.otps.findLatest(this.d.db, request.email, request.purpose);
    const wait = latest ? latest.createdAt.getTime() + OTP_RESEND_COOLDOWN_MS - now.getTime() : 0;
    if (wait > 0) throw new RateLimitedError(Math.ceil(wait / 1000));
    await enforceRateLimit(this.d.rateLimiter, `otp-send:email:${request.email}`, OTP_LIMITS.sendPerEmail);
    await enforceRateLimit(this.d.rateLimiter, `otp-send:ip:${rc.ip ?? "unknown"}`, OTP_LIMITS.sendPerIp);

    const code = generateOtpCode(this.d.random);
    const codeHash = await hashOtpCode(this.d.hmac, { purpose: request.purpose, email: request.email, code });
    await this.d.tx.run((tx) =>
      this.d.otps.insert(tx, {
        id: this.d.random.uuid(), email: request.email, customerId: request.customerId, purpose: request.purpose,
        codeHash, maxAttempts: OTP_MAX_ATTEMPTS, expiresAt: new Date(now.getTime() + OTP_TTL_MS), ip: rc.ip ?? null, now,
      }),
    );
    await this.d.email.send({ to: request.email, ...otpEmail(request.purpose, code) });
    this.d.securityCounters.record("otp_sent");
  }

  /**
   * Like `issue`, but a cooldown or cap silently skips the send. For answers that must look the
   * same whether or not an account exists (sign-up, login, forgot password).
   */
  async issueQuietly(rc: RequestContext, request: OtpRequest): Promise<void> {
    try {
      await this.issue(rc, request);
    } catch (error) {
      if (!(error instanceof RateLimitedError)) throw error;
    }
  }

  /**
   * Checks a typed code against the newest one. A wrong code is counted in its own transaction,
   * so the count survives the error.
   * @returns the code's record, to `consume` in the caller's transaction.
   * @throws ValidationError (field `code`): wrong (with attempts left) or expired/used.
   */
  async check(rc: RequestContext, request: { readonly email: string; readonly purpose: OtpPurpose; readonly code: string }): Promise<OtpRecord> {
    await enforceRateLimit(this.d.rateLimiter, `otp-verify:ip:${rc.ip ?? "unknown"}`, OTP_LIMITS.verifyPerIp);
    const typed = normalizeOtpCode(request.code);
    const latest = await this.d.otps.findLatest(this.d.db, request.email, request.purpose);
    if (!latest || typed === null) throw expired();
    const typedHash = await hashOtpCode(this.d.hmac, { purpose: request.purpose, email: request.email, code: typed });
    const result = checkOtp(latest, typedHash, this.d.clock.now());
    if (result === "expired") throw expired();
    if (result === "wrong") {
      await this.d.tx.run((tx) => this.d.otps.recordWrongAttempt(tx, latest.id));
      throw wrong(attemptsLeftAfterWrong(latest));
    }
    return latest;
  }

  /** Marks a checked code as used. @throws ValidationError when another request used it first. */
  async consume(tx: Tx, otp: OtpRecord): Promise<void> {
    if (!(await this.d.otps.consume(tx, otp.id, this.d.clock.now()))) throw expired();
  }
}
