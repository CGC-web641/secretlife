import { describe, expect, it } from "vitest";
import { SeededRandom } from "@/server/adapters/random";
import { AesGcmSecretBox } from "@/server/lib/secret-box";
import { generateRecoveryCodes, hashRecoveryCode, normalizeRecoveryCode, RECOVERY_CODE_COUNT } from "../domain/recovery-codes";
import { generateTotpCode, generateTotpSecret, otpauthUri, totpStep, verifyTotp } from "../domain/totp";
import { TEST_AUTH_ENCRYPTION_KEY } from "@/tests/setup/test-container";

const SECRET = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";
const NOW = new Date("2026-12-10T08:00:15.000Z");
const STEP_MS = 30_000;

function codeAt(offsetSteps: number): string {
  return generateTotpCode(SECRET, new Date(NOW.getTime() + offsetSteps * STEP_MS));
}

describe("TOTP", () => {
  it("accepts a valid code in the current step and returns that step", () => {
    expect(verifyTotp({ secretBase32: SECRET, code: codeAt(0), now: NOW, lastUsedStep: null })).toBe(totpStep(NOW));
  });

  it("accepts the previous and next step (window ±1)", () => {
    expect(verifyTotp({ secretBase32: SECRET, code: codeAt(-1), now: NOW, lastUsedStep: null })).toBe(totpStep(NOW) - 1);
    expect(verifyTotp({ secretBase32: SECRET, code: codeAt(1), now: NOW, lastUsedStep: null })).toBe(totpStep(NOW) + 1);
  });

  it("rejects codes two steps away", () => {
    expect(verifyTotp({ secretBase32: SECRET, code: codeAt(-2), now: NOW, lastUsedStep: null })).toBeNull();
    expect(verifyTotp({ secretBase32: SECRET, code: codeAt(2), now: NOW, lastUsedStep: null })).toBeNull();
  });

  it("rejects a replay of the same step, and of an earlier step", () => {
    const step = totpStep(NOW);
    expect(verifyTotp({ secretBase32: SECRET, code: codeAt(0), now: NOW, lastUsedStep: step })).toBeNull();
    expect(verifyTotp({ secretBase32: SECRET, code: codeAt(-1), now: NOW, lastUsedStep: step - 1 })).toBeNull();
  });

  it("rejects malformed codes and tolerates a space in the middle", () => {
    expect(verifyTotp({ secretBase32: SECRET, code: "12345", now: NOW, lastUsedStep: null })).toBeNull();
    expect(verifyTotp({ secretBase32: SECRET, code: "abcdef", now: NOW, lastUsedStep: null })).toBeNull();
    const spaced = `${codeAt(0).slice(0, 3)} ${codeAt(0).slice(3)}`;
    expect(verifyTotp({ secretBase32: SECRET, code: spaced, now: NOW, lastUsedStep: null })).toBe(totpStep(NOW));
  });

  it("generates a 160-bit base32 secret from the injected Random", () => {
    const secret = generateTotpSecret(new SeededRandom(1));
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(generateTotpSecret(new SeededRandom(1))).toBe(secret);
  });

  it("builds a standard otpauth URI (SHA1, 6 digits, 30 s)", () => {
    const uri = new URL(otpauthUri("owner@secretlife.test", SECRET));
    expect(uri.protocol).toBe("otpauth:");
    expect(uri.searchParams.get("secret")).toBe(SECRET);
    expect(uri.searchParams.get("algorithm")).toBe("SHA1");
    expect(uri.searchParams.get("digits")).toBe("6");
    expect(uri.searchParams.get("period")).toBe("30");
    expect(uri.searchParams.get("issuer")).toBe("Secret Life Admin");
  });

  it("stores the secret encrypted, never in plain text", async () => {
    const sealed = await new AesGcmSecretBox(TEST_AUTH_ENCRYPTION_KEY, new SeededRandom(2)).encrypt(SECRET, "totp:u1");
    expect(sealed).not.toContain(SECRET);
    expect(sealed.startsWith("v1.")).toBe(true);
  });
});

describe("recovery codes", () => {
  it("generates ten distinct, readable codes", () => {
    const codes = generateRecoveryCodes(new SeededRandom(5));
    expect(codes).toHaveLength(RECOVERY_CODE_COUNT);
    expect(new Set(codes).size).toBe(RECOVERY_CODE_COUNT);
    for (const code of codes) expect(code).toMatch(/^[2-9A-HJKMNP-Z]{4}(-[2-9A-HJKMNP-Z]{4}){3}$/);
  });

  it("hashes the normalised form, so case, spaces and dashes don't matter", async () => {
    expect(normalizeRecoveryCode(" k7qm-2xrd 9fht-wp4n ")).toBe("K7QM2XRD9FHTWP4N");
    expect(await hashRecoveryCode("k7qm 2xrd 9fht wp4n")).toBe(await hashRecoveryCode("K7QM-2XRD-9FHT-WP4N"));
    expect(await hashRecoveryCode("K7QM-2XRD-9FHT-WP4N")).toMatch(/^[0-9a-f]{64}$/);
  });
});
