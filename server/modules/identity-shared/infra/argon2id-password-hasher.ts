import "server-only";
import { argon2id } from "@noble/hashes/argon2.js";
import type { Random } from "@/server/adapters/random";
import type { PasswordHasher } from "../ports";

// Plain JavaScript on purpose (ADR 0024): Workers refuse to compile WebAssembly from bytes at
// runtime, which is how hash-wasm loads, so every sign-up and login failed once deployed.

/** OWASP minimum for argon2id: m = 19 MiB, t = 2, p = 1 (prompt 03). */
export const ARGON2_PARAMS = { memorySize: 19_456, iterations: 2, parallelism: 1, hashLength: 32 } as const;
const SALT_BYTES = 16;

// A real argon2id hash (same parameters) of a random value nobody knows. Verifying against it
// costs the same as a real check, which hides whether an account exists.
const DUMMY_HASH =
  "$argon2id$v=19$m=19456,t=2,p=1$WWhiUYxheT862AHE4EFpVQ$zL3F04vF/J/q4HZpX9vOHW9aLfOibHXD8WdoLJFftmY";

const ENCODED = /^\$argon2id\$v=19\$m=(\d{1,7}),t=(\d{1,2}),p=(\d{1,2})\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/u;

/** Base64 without padding, as the encoded argon2 format uses. */
function toBase64(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/=+$/u, "");
}

function fromBase64(text: string): Uint8Array {
  return Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
}

/** Compares every byte, so the time taken doesn't show where the first difference is. */
function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  a.forEach((byte, i) => {
    difference |= byte ^ (b[i] ?? 0);
  });
  return difference === 0;
}

export class Argon2idPasswordHasher implements PasswordHasher {
  constructor(private readonly random: Random) {}

  async hash(password: string): Promise<string> {
    const { memorySize: m, iterations: t, parallelism: p, hashLength: dkLen } = ARGON2_PARAMS;
    const salt = this.random.bytes(SALT_BYTES);
    const digest = argon2id(password, salt, { m, t, p, dkLen });
    return `$argon2id$v=19$m=${m},t=${t},p=${p}$${toBase64(salt)}$${toBase64(digest)}`;
  }

  async verify(encodedHash: string, password: string): Promise<boolean> {
    const [, m, t, p, salt, digest] = ENCODED.exec(encodedHash) ?? [];
    if (salt === undefined || digest === undefined) return false;
    try {
      const expected = fromBase64(digest);
      const actual = argon2id(password, fromBase64(salt), { m: Number(m), t: Number(t), p: Number(p), dkLen: expected.length });
      return sameBytes(actual, expected);
    } catch {
      return false; // a stored hash with impossible parameters or broken base64
    }
  }

  async verifyDummy(password: string): Promise<void> {
    await this.verify(DUMMY_HASH, password);
  }
}
