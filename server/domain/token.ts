import "server-only";
import type { Random } from "@/server/adapters/random";
import type { Brand } from "@/server/domain/brand";
import { sha256Hex, timingSafeEqual } from "@/server/lib/crypto";
import { NotFoundError } from "@/server/lib/errors";

/** sha256 hex of a token: the only form that is ever stored. */
export type TokenHash = Brand<string, "TokenHash">;

export const TOKEN_BYTES = 32;
// 32 random bytes encode to 43 base64url characters.
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/**
 * A secret, unguessable link token (order tracking, proof approval, staff invites).
 * The raw value is shown to its holder once; the database keeps only `hash()`.
 */
export class Token {
  private constructor(readonly value: string) {}

  static generate(random: Random): Token {
    return new Token(random.token(TOKEN_BYTES));
  }

  /**
   * Parses a token from a URL or form. A malformed token is treated exactly like an unknown
   * one (NotFoundError), so callers can't tell the difference.
   */
  static parse(raw: string): Token {
    if (!TOKEN_PATTERN.test(raw)) throw new NotFoundError();
    return new Token(raw);
  }

  async hash(): Promise<TokenHash> {
    return (await sha256Hex(this.value)) as TokenHash;
  }

  /** Constant-time comparison against a stored hash. */
  async matches(storedHash: string): Promise<boolean> {
    return timingSafeEqual(await this.hash(), storedHash);
  }

  /** Keeps the raw token out of logs and JSON. */
  toJSON(): string {
    return "[token]";
  }

  toString(): string {
    return "[token]";
  }
}
