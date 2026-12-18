import "server-only";
import { Secret, TOTP } from "otpauth";
import type { Random } from "@/server/adapters/random";

/** RFC 6238 settings every authenticator app supports (prompt 03). */
const ISSUER = "Secret Life Admin";
const SETTINGS = { algorithm: "SHA1", digits: 6, period: 30 } as const;
const WINDOW = 1;
const SECRET_BYTES = 20;
const CODE_PATTERN = /^[0-9]{6}$/;

function totpFor(secretBase32: string, label = "staff"): TOTP {
  return new TOTP({ issuer: ISSUER, label, secret: Secret.fromBase32(secretBase32), ...SETTINGS });
}

/** A new random TOTP secret, base32 (what authenticator apps expect). */
export function generateTotpSecret(random: Random): string {
  return new Secret({ buffer: Uint8Array.from(random.bytes(SECRET_BYTES)).buffer }).base32;
}

/** `otpauth://` URI for the QR code. The label is the staff email, shown only in the app. */
export function otpauthUri(email: string, secretBase32: string): string {
  return totpFor(secretBase32, email).toString();
}

/** The 30-second step that contains `now`. */
export function totpStep(now: Date): number {
  return Math.floor(now.getTime() / 1000 / SETTINGS.period);
}

/**
 * Checks a code against the current step ± 1. A code whose step is at or before
 * `lastUsedStep` is rejected, so a code can't be used twice (replay protection).
 * @returns the accepted step (store it as the new `lastUsedStep`), or null.
 */
export function verifyTotp(input: {
  readonly secretBase32: string;
  readonly code: string;
  readonly now: Date;
  readonly lastUsedStep: number | null;
}): number | null {
  const code = input.code.replace(/\s/g, "");
  if (!CODE_PATTERN.test(code)) return null;
  const delta = totpFor(input.secretBase32).validate({
    token: code,
    timestamp: input.now.getTime(),
    window: WINDOW,
    afterCounter: input.lastUsedStep,
  });
  return delta === null ? null : totpStep(input.now) + delta;
}

/** Test and tooling helper: the code an authenticator app would show at `now`. */
export function generateTotpCode(secretBase32: string, now: Date): string {
  return totpFor(secretBase32).generate({ timestamp: now.getTime() });
}
