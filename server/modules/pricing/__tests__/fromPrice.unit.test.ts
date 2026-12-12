import { describe, expect, it } from "vitest";
import { fromPrice, PricingInputError } from "@/server/modules/pricing";

describe("fromPrice", () => {
  it("picks the cheapest size plus the cheapest active colour surcharge", () => {
    expect(fromPrice([549_000, 349_000, 799_000], 30_000, null)).toBe(379_000);
  });

  it("applies the discount to that combined price", () => {
    // (3,490 + 1,500) at 15% = 4241.5 → 4,242.
    expect(fromPrice([3_490, 9_990], 1_500, 15)).toBe(4_242);
  });

  it("works with a single size and no surcharge", () => {
    expect(fromPrice([549_000], 0, null)).toBe(549_000);
  });

  it("throws when the product has no size", () => {
    expect(() => fromPrice([], 0, null)).toThrow(PricingInputError);
  });

  it("throws on an invalid size price", () => {
    expect(() => fromPrice([549_000, 0], 0, null)).toThrow(PricingInputError);
  });
});
