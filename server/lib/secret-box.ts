import "server-only";
import type { Random } from "@/server/adapters/random";
import { base64UrlDecode, base64UrlEncode } from "@/server/lib/crypto";
import { InternalError } from "@/server/lib/errors";

/**
 * Encrypts small secrets at rest (staff TOTP secrets, tokens waiting in the outbox).
 * `context` binds a ciphertext to its use (e.g. `totp:<userId>`): decrypting with a different
 * context fails, so a value copied into another row or purpose is useless.
 */
export interface SecretBox {
  encrypt(plaintext: string, context: string): Promise<string>;
  /** Throws InternalError when the ciphertext was tampered with or the context differs. */
  decrypt(ciphertext: string, context: string): Promise<string>;
}

const VERSION = "v1";
const IV_BYTES = 12;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function decodeKey(keyBase64: string): Uint8Array<ArrayBuffer> {
  const bytes = Uint8Array.from(atob(keyBase64), (c) => c.charCodeAt(0));
  if (bytes.length !== 32) throw new InternalError("AUTH_ENCRYPTION_KEY must be 32 bytes");
  return bytes;
}

/** AES-256-GCM (Web Crypto). Output: `v1.<iv>.<ciphertext+tag>`, both base64url. */
export class AesGcmSecretBox implements SecretBox {
  private key: Promise<CryptoKey> | undefined;

  constructor(
    private readonly keyBase64: string,
    private readonly random: Random,
  ) {}

  async encrypt(plaintext: string, context: string): Promise<string> {
    const iv = Uint8Array.from(this.random.bytes(IV_BYTES));
    const sealed = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: encoder.encode(context) },
      await this.cryptoKey(),
      encoder.encode(plaintext),
    );
    return `${VERSION}.${base64UrlEncode(iv)}.${base64UrlEncode(new Uint8Array(sealed))}`;
  }

  async decrypt(ciphertext: string, context: string): Promise<string> {
    const [version, ivPart, dataPart] = ciphertext.split(".");
    const iv = base64UrlDecode(ivPart ?? "");
    const data = base64UrlDecode(dataPart ?? "");
    if (version !== VERSION || iv?.length !== IV_BYTES || data === null) throw new InternalError("Malformed ciphertext");
    try {
      const opened = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: Uint8Array.from(iv), additionalData: encoder.encode(context) },
        await this.cryptoKey(),
        Uint8Array.from(data),
      );
      return decoder.decode(opened);
    } catch (cause) {
      throw new InternalError("Ciphertext could not be decrypted", { cause });
    }
  }

  private cryptoKey(): Promise<CryptoKey> {
    this.key ??= crypto.subtle.importKey("raw", decodeKey(this.keyBase64), "AES-GCM", false, ["encrypt", "decrypt"]);
    return this.key;
  }
}
