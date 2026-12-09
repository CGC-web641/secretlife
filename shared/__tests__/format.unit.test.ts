import { describe, expect, it } from "vitest";
import { formatLkr } from "@/shared/format";

describe("formatLkr", () => {
  it.each([
    [419_000, "Rs 4,190.00"],
    [1_200_000, "Rs 12,000.00"],
    [5, "Rs 0.05"],
    [0, "Rs 0.00"],
    [-40_050, "-Rs 400.50"],
  ])("formats %i cents as %s", (cents, expected) => {
    expect(formatLkr(cents)).toBe(expected);
  });

  it("refuses non-integer input", () => {
    expect(() => formatLkr(10.5)).toThrow(RangeError);
  });
});
