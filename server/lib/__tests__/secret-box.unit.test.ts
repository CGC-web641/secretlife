import { describe, expect, it } from "vitest";
import { SeededRandom } from "@/server/adapters/random";
import { InternalError } from "@/server/lib/errors";
import { AesGcmSecretBox } from "@/server/lib/secret-box";

const KEY = "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=";

function box(key = KEY): AesGcmSecretBox {
  return new AesGcmSecretBox(key, new SeededRandom(7));
}

describe("AesGcmSecretBox", () => {
  it("round-trips a secret and never stores the plain text", async () => {
    const sealed = await box().encrypt("JBSWY3DPEHPK3PXP", "totp:user-1");
    expect(sealed).toMatch(/^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]+$/);
    expect(sealed).not.toContain("JBSWY3DPEHPK3PXP");
    await expect(box().decrypt(sealed, "totp:user-1")).resolves.toBe("JBSWY3DPEHPK3PXP");
  });

  it("uses a fresh IV each time, so equal secrets give different ciphertexts", async () => {
    const b = box();
    expect(await b.encrypt("same", "c")).not.toBe(await b.encrypt("same", "c"));
  });

  it("rejects a ciphertext opened with a different context", async () => {
    const sealed = await box().encrypt("secret", "totp:user-1");
    await expect(box().decrypt(sealed, "totp:user-2")).rejects.toBeInstanceOf(InternalError);
  });

  it("rejects a tampered ciphertext", async () => {
    const sealed = await box().encrypt("secret", "c");
    const tampered = sealed.slice(0, -2) + (sealed.endsWith("A") ? "BB" : "AA");
    await expect(box().decrypt(tampered, "c")).rejects.toBeInstanceOf(InternalError);
  });

  it("rejects malformed input and a different key", async () => {
    await expect(box().decrypt("v2.abc.def", "c")).rejects.toBeInstanceOf(InternalError);
    await expect(box().decrypt("garbage", "c")).rejects.toBeInstanceOf(InternalError);
    const sealed = await box().encrypt("secret", "c");
    const other = box("HxwbGhkYFxYVFBMSERAPDg0MCwoJCAcGBQQDAgEAAAA=");
    await expect(other.decrypt(sealed, "c")).rejects.toBeInstanceOf(InternalError);
  });

  it("refuses a key that isn't 32 bytes", async () => {
    await expect(box("AAECAwQ=").encrypt("x", "c")).rejects.toBeInstanceOf(InternalError);
  });
});
