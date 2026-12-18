import "server-only";
import type { Random } from "@/server/adapters/random";
import { sha256Hex } from "@/server/lib/crypto";

export const RECOVERY_CODE_COUNT = 10;

// Crockford-style alphabet: no 0/O or 1/I/L, so codes survive being read aloud or written down.
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const GROUPS = 4;
const GROUP_LENGTH = 4;

/**
 * Ten one-time codes like `K7QM-2XRD-9FHT-WP4N` (16 symbols from 31, about 79 bits each).
 * That is enough entropy for a plain sha256 at rest.
 */
export function generateRecoveryCodes(random: Random): string[] {
  return Array.from({ length: RECOVERY_CODE_COUNT }, () => {
    const symbols = randomSymbols(random, GROUPS * GROUP_LENGTH);
    const groups: string[] = [];
    for (let g = 0; g < GROUPS; g++) groups.push(symbols.slice(g * GROUP_LENGTH, (g + 1) * GROUP_LENGTH));
    return groups.join("-");
  });
}

// Rejection sampling: bytes at or above the largest multiple of 31 are skipped, so every
// symbol is equally likely (a plain `byte % 31` would favour the first eight).
const UNBIASED_LIMIT = 256 - (256 % ALPHABET.length);

function randomSymbols(random: Random, count: number): string {
  let out = "";
  while (out.length < count) {
    for (const byte of random.bytes(count)) {
      if (byte < UNBIASED_LIMIT && out.length < count) out += ALPHABET[byte % ALPHABET.length] ?? "";
    }
  }
  return out;
}

/** Upper-cases and drops spaces and dashes, so `k7qm 2xrd...` matches `K7QM-2XRD-...`. */
export function normalizeRecoveryCode(code: string): string {
  return code.toUpperCase().replace(/[\s-]/g, "");
}

export function hashRecoveryCode(code: string): Promise<string> {
  return sha256Hex(`recovery:${normalizeRecoveryCode(code)}`);
}
