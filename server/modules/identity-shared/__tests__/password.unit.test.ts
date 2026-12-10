import { describe, expect, it } from "vitest";
import { SeededRandom } from "@/server/adapters/random";
import { ValidationError } from "@/server/lib/errors";
import {
  ARGON2_PARAMS,
  createPasswordHasher,
  isBreached,
  passwordPolicyProblems,
  validatePasswordPolicy,
} from "@/server/modules/identity-shared";

const EMAIL = "owner@secretlife.test";
const hasher = createPasswordHasher(new SeededRandom(3));

describe("PasswordHasher (argon2id)", () => {
  it("verifies the password it hashed", async () => {
    const hash = await hasher.hash("correct horse battery staple");
    await expect(hasher.verify(hash, "correct horse battery staple")).resolves.toBe(true);
  });

  it("rejects a wrong password", async () => {
    const hash = await hasher.hash("correct horse battery staple");
    await expect(hasher.verify(hash, "correct horse battery stapler")).resolves.toBe(false);
  });

  it("uses a fresh salt, so the same password hashes differently", async () => {
    expect(await hasher.hash("same password here")).not.toBe(await hasher.hash("same password here"));
  });

  it("uses argon2id with m >= 19 MiB, t >= 2, p = 1", async () => {
    const hash = await hasher.hash("correct horse battery staple");
    const match = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$/.exec(hash);
    expect(match).not.toBeNull();
    const [, m, t, p] = (match ?? []).map(Number);
    expect(m).toBeGreaterThanOrEqual(19_456);
    expect(t).toBeGreaterThanOrEqual(2);
    expect(p).toBe(1);
    expect(ARGON2_PARAMS.memorySize).toBe(m);
  });

  it("returns false instead of throwing for a malformed stored hash", async () => {
    await expect(hasher.verify("not-a-hash", "anything at all")).resolves.toBe(false);
  });

  it("runs a dummy verification for unknown accounts without failing", async () => {
    await expect(hasher.verifyDummy("anything at all")).resolves.toBeUndefined();
  });
});

describe("password policy", () => {
  it("accepts a long, uncommon password", () => {
    expect(passwordPolicyProblems("Frames-for-Amma-2026", EMAIL)).toEqual([]);
    expect(() => validatePasswordPolicy("Frames-for-Amma-2026", EMAIL)).not.toThrow();
  });

  it("rejects fewer than 12 characters", () => {
    expect(passwordPolicyProblems("Short-pw-11", EMAIL)).toEqual(["Use at least 12 characters."]);
  });

  it("accepts exactly 12 and 128 characters", () => {
    expect(passwordPolicyProblems("Kandy-Frame1", EMAIL)).toEqual([]);
    expect(passwordPolicyProblems("x7".repeat(64), EMAIL)).toEqual([]);
  });

  it("rejects more than 128 characters", () => {
    expect(passwordPolicyProblems(`${"x7".repeat(64)}z`, EMAIL)).toEqual(["Use at most 128 characters."]);
  });

  it("rejects a common password, whatever its case", () => {
    expect(isBreached("password")).toBe(true);
    expect(isBreached("PassWord")).toBe(true);
    expect(isBreached("Frames-for-Amma-2026")).toBe(false);
    expect(passwordPolicyProblems("Unbelievable", EMAIL)).toContain("This password is too common. Choose another.");
  });

  it("rejects the email as the password", () => {
    expect(passwordPolicyProblems("Owner@SecretLife.test", EMAIL)).toContain("Don't use your email as your password.");
  });

  it("throws a ValidationError on the password field", () => {
    try {
      validatePasswordPolicy("short", EMAIL);
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(ValidationError);
      expect((error as ValidationError).fieldErrors?.password).toContain("Use at least 12 characters.");
    }
  });
});
