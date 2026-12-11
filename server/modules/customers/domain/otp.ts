import "server-only";
import type { Random } from "@/server/adapters/random";
import type { Hmac } from "@/server/lib/hmac";
import { timingSafeEqual } from "@/server/lib/crypto";

export type OtpPurpose = "verify_email" | "reset_password" | "change_email";

/** Prompt 03B: 6 digits, 10 minutes, 5 attempts, 60 s between sends. */
export const OTP_DIGITS = 6;
export const OTP_TTL_MS = 10 * 60_000;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_COOLDOWN_MS = 60_000;

const RANGE = 10 ** OTP_DIGITS;
// The largest multiple of 1,000,000 below 2^32: values at or above it are redrawn, so every
// code is exactly equally likely (no modulo bias).
const UNBIASED_LIMIT = Math.floor(2 ** 32 / RANGE) * RANGE;

/** A uniformly random 6-digit code ("000000"–"999999") from the injected CSPRNG. */
export function generateOtpCode(random: Random): string {
  for (;;) {
    const bytes = random.bytes(4);
    const value = new DataView(bytes.buffer, bytes.byteOffset, 4).getUint32(0);
    if (value < UNBIASED_LIMIT) return String(value % RANGE).padStart(OTP_DIGITS, "0");
  }
}

/** Accepts "123 456" or "123-456" as typed or pasted; null when it isn't 6 digits. */
export function normalizeOtpCode(input: string): string | null {
  const digits = input.replace(/[\s-]/g, "");
  return /^[0-9]{6}$/.test(digits) ? digits : null;
}

/**
 * The stored form of a code: HMAC-SHA-256 with AUTH_SECRET, bound to the purpose and email so a
 * code for one can never be used for another. The plain code is never stored.
 */
export function hashOtpCode(hmac: Hmac, input: { readonly purpose: OtpPurpose; readonly email: string; readonly code: string }): Promise<string> {
  return hmac.hex(`otp:${input.purpose}:${input.email}:${input.code}`);
}

export interface OtpState {
  readonly codeHash: string;
  readonly attempts: number;
  readonly maxAttempts: number;
  readonly expiresAt: Date;
  readonly consumedAt: Date | null;
}

export type OtpCheck = "ok" | "wrong" | "expired";

/**
 * Checks a typed code against the latest issued one. Used, expired and used-up codes are all
 * "expired" (the customer's fix is the same: send a new code). Compared in constant time.
 */
export function checkOtp(state: OtpState, typedHash: string, now: Date): OtpCheck {
  if (state.consumedAt !== null) return "expired";
  if (now.getTime() >= state.expiresAt.getTime()) return "expired";
  if (state.attempts >= state.maxAttempts) return "expired";
  return timingSafeEqual(state.codeHash, typedHash) ? "ok" : "wrong";
}

/** Attempts left after one more wrong code. */
export function attemptsLeftAfterWrong(state: OtpState): number {
  return Math.max(0, state.maxAttempts - state.attempts - 1);
}
