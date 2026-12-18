import { describe, expect, it } from "vitest";
import { CryptoRandom, SeededRandom } from "@/server/adapters/random";
import { Token } from "@/server/domain/token";
import { NotFoundError } from "@/server/lib/errors";

describe("Token", () => {
  it("generates 43-character base64url tokens from 32 random bytes", () => {
    const token = Token.generate(new CryptoRandom());
    expect(token.value).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it("matches its own hash and not another token's", async () => {
    const random = new SeededRandom(1);
    const a = Token.generate(random);
    const b = Token.generate(random);
    const stored = await a.hash();
    expect(stored).toMatch(/^[0-9a-f]{64}$/);
    await expect(a.matches(stored)).resolves.toBe(true);
    await expect(b.matches(stored)).resolves.toBe(false);
  });

  it("parses a well-formed token from a URL", async () => {
    const original = Token.generate(new SeededRandom(2));
    const parsed = Token.parse(original.value);
    await expect(parsed.matches(await original.hash())).resolves.toBe(true);
  });

  it.each(["", "short", "x".repeat(44), `${"a".repeat(42)}!`])("treats malformed input %j as not found", (raw) => {
    expect(() => Token.parse(raw)).toThrow(NotFoundError);
  });

  it("never serialises the raw value", () => {
    const token = Token.generate(new SeededRandom(3));
    expect(JSON.stringify({ token })).toBe('{"token":"[token]"}');
    expect(`${token}`).toBe("[token]");
  });
});
