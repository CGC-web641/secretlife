import "server-only";
import { base64UrlEncode } from "@/server/lib/crypto";

/** Source of randomness. Inject it; never call `Math.random()` or `crypto` directly in services. */
export interface Random {
  /** RFC 4122 version 4 UUID. */
  uuid(): string;
  /** `bytes` random bytes, base64url-encoded (32 bytes → 43 chars). */
  token(bytes: number): string;
  bytes(count: number): Uint8Array;
}

function formatUuidV4(bytes: Uint8Array): string {
  const b = Uint8Array.from(bytes.subarray(0, 16));
  b[6] = ((b[6] ?? 0) & 0x0f) | 0x40;
  b[8] = ((b[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Cryptographically secure randomness (Web Crypto). */
export class CryptoRandom implements Random {
  uuid(): string {
    return crypto.randomUUID();
  }

  token(bytes: number): string {
    return base64UrlEncode(this.bytes(bytes));
  }

  bytes(count: number): Uint8Array {
    return crypto.getRandomValues(new Uint8Array(count));
  }
}

/**
 * Deterministic randomness for tests (mulberry32). Same seed, same sequence.
 * Never use outside tests: it is predictable by design.
 */
export class SeededRandom implements Random {
  private state: number;

  constructor(seed = 20520) {
    this.state = seed >>> 0;
  }

  uuid(): string {
    return formatUuidV4(this.bytes(16));
  }

  token(bytes: number): string {
    return base64UrlEncode(this.bytes(bytes));
  }

  bytes(count: number): Uint8Array {
    const out = new Uint8Array(count);
    for (let i = 0; i < count; i++) out[i] = this.next() & 0xff;
    return out;
  }

  private next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  }
}
