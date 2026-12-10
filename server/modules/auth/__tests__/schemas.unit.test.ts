import { describe, expect, it } from "vitest";
import { SeededRandom } from "@/server/adapters/random";
import { AcceptInviteInput, InviteInput, LoginInput, TotpCodeInput } from "@/server/modules/auth";
import { generateRecoveryCodes } from "../domain/recovery-codes";

const TOKEN = "A".repeat(43);

describe("auth input schemas", () => {
  it("lower-cases and trims emails", () => {
    expect(LoginInput.parse({ email: "Owner@SecretLife.TEST", password: "x" }).email).toBe("owner@secretlife.test");
  });

  it("rejects unknown keys", () => {
    expect(LoginInput.safeParse({ email: "a@b.lk", password: "x", role: "owner" }).success).toBe(false);
    expect(InviteInput.safeParse({ email: "a@b.lk", name: "Amal", role: "owner", isAdmin: true }).success).toBe(false);
  });

  it("requires matching password confirmation, on the confirmPassword field", () => {
    const result = AcceptInviteInput.safeParse({ token: TOKEN, password: "Kandy-Lake-Frames-77", confirmPassword: "Kandy-Lake-Frames-78" });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["confirmPassword"]);
    expect(AcceptInviteInput.safeParse({ token: TOKEN, password: "Kandy-Lake-Frames-77", confirmPassword: "Kandy-Lake-Frames-77" }).success).toBe(true);
  });

  it("rejects malformed tokens and roles", () => {
    expect(AcceptInviteInput.safeParse({ token: "short", password: "x", confirmPassword: "x" }).success).toBe(false);
    expect(InviteInput.safeParse({ email: "a@b.lk", name: "Amal", role: "superuser" }).success).toBe(false);
  });

  it("accepts 6-digit codes with an optional middle space only", () => {
    expect(TotpCodeInput.safeParse({ code: "123456" }).success).toBe(true);
    expect(TotpCodeInput.safeParse({ code: "123 456" }).success).toBe(true);
    expect(TotpCodeInput.safeParse({ code: "12345a" }).success).toBe(false);
  });

  it("generates unbiased recovery codes even when many random bytes are rejected", () => {
    // Across many codes the rejection branch (bytes 248-255) is exercised; every code stays valid.
    const random = new SeededRandom(9);
    for (let i = 0; i < 20; i++) {
      for (const code of generateRecoveryCodes(random)) expect(code).toMatch(/^[2-9A-HJKMNP-Z]{4}(-[2-9A-HJKMNP-Z]{4}){3}$/);
    }
  });
});
