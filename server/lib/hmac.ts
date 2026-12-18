import "server-only";
import { hmacSha256Hex } from "@/server/lib/crypto";
import { InternalError } from "@/server/lib/errors";

/** Keyed hash for values we must recognise later but never store in plain form (OTP codes). */
export interface Hmac {
  /** HMAC-SHA-256 of `message` as 64 lowercase hex characters. */
  hex(message: string): Promise<string>;
}

/** HMAC-SHA-256 with a key given as base64 (AUTH_SECRET: at least 32 bytes). */
export class HmacSha256 implements Hmac {
  private readonly key: Uint8Array;

  constructor(keyBase64: string) {
    let key: Uint8Array;
    try {
      key = Uint8Array.from(atob(keyBase64), (c) => c.charCodeAt(0));
    } catch {
      throw new InternalError("The HMAC key is not valid base64");
    }
    if (key.length < 32) throw new InternalError("The HMAC key must be at least 32 bytes");
    this.key = key;
  }

  hex(message: string): Promise<string> {
    return hmacSha256Hex(this.key, message);
  }
}
