import { describe, expect, it } from "vitest";
import { CryptoRandom, SeededRandom, type Random } from "@/server/adapters/random";
import { isUuid } from "@/server/domain/ids";

/** Behaviour every Random must share, real or seeded. */
function describeRandomContract(name: string, create: () => Random): void {
  describe(`Random contract: ${name}`, () => {
    it("produces distinct v4 UUIDs", () => {
      const random = create();
      const ids = new Set(Array.from({ length: 50 }, () => random.uuid()));
      expect(ids.size).toBe(50);
      for (const id of ids) {
        expect(isUuid(id)).toBe(true);
        expect(id[14]).toBe("4");
      }
    });

    it("produces base64url tokens of the expected length", () => {
      const random = create();
      expect(random.token(32)).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(random.token(16)).toMatch(/^[A-Za-z0-9_-]{22}$/);
      expect(random.token(32)).not.toBe(random.token(32));
    });

    it("returns the requested number of bytes", () => {
      expect(create().bytes(7)).toHaveLength(7);
    });
  });
}

describeRandomContract("crypto", () => new CryptoRandom());
describeRandomContract("seeded", () => new SeededRandom(7));

describe("SeededRandom", () => {
  it("repeats the same sequence for the same seed", () => {
    expect(new SeededRandom(42).uuid()).toBe(new SeededRandom(42).uuid());
    expect(new SeededRandom(42).uuid()).not.toBe(new SeededRandom(43).uuid());
  });
});
