import { describe, expect, it } from "vitest";
import type { HumanVerifier } from "@/server/adapters/human-check/types";

/**
 * Contract for an enabled `HumanVerifier`: the token it was set up to accept passes, and anything
 * else (missing, wrong, oversized) fails. The fake and Cloudflare's adapter must agree.
 */
export function humanVerifierContract(name: string, make: () => { readonly verifier: HumanVerifier; readonly goodToken: string }): void {
  describe(`HumanVerifier contract: ${name}`, () => {
    it("is enabled", () => {
      expect(make().verifier.enabled).toBe(true);
    });

    it("accepts the valid token", async () => {
      const { verifier, goodToken } = make();
      await expect(verifier.verify(goodToken, "203.0.113.5")).resolves.toBe(true);
    });

    it("refuses a missing, empty or wrong token", async () => {
      const { verifier } = make();
      await expect(verifier.verify(undefined, "203.0.113.5")).resolves.toBe(false);
      await expect(verifier.verify("", "203.0.113.5")).resolves.toBe(false);
      await expect(verifier.verify("forged", "203.0.113.5")).resolves.toBe(false);
    });

    it("refuses an oversized token", async () => {
      const { verifier } = make();
      await expect(verifier.verify("x".repeat(2049), undefined)).resolves.toBe(false);
    });
  });
}
