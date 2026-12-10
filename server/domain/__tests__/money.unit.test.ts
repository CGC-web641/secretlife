import { describe, expect, it } from "vitest";
import { Money } from "@/server/domain/money";
import { ValidationError } from "@/server/lib/errors";

describe("Money", () => {
  it.each([-1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1])("refuses %s cents", (value) => {
    expect(() => Money.ofCents(value)).toThrow(ValidationError);
  });

  it("adds, multiplies and sums exactly", () => {
    const frame = Money.ofCents(419_000);
    expect(frame.multiply(3).add(Money.ofCents(40_000)).cents).toBe(1_297_000);
    expect(Money.sum([Money.ofCents(10), Money.ofCents(20)]).cents).toBe(30);
    expect(Money.sum([]).isZero()).toBe(true);
  });

  it("refuses to go negative on subtract", () => {
    expect(() => Money.ofCents(100).subtract(Money.ofCents(101))).toThrow(ValidationError);
    expect(Money.ofCents(100).subtract(Money.ofCents(100)).isZero()).toBe(true);
  });

  it("refuses fractional or negative quantities", () => {
    expect(() => Money.ofCents(100).multiply(1.5)).toThrow(ValidationError);
    expect(() => Money.ofCents(100).multiply(-1)).toThrow(ValidationError);
  });

  it("compares by value", () => {
    expect(Money.ofCents(5).equals(Money.ofCents(5))).toBe(true);
    expect(Money.ofCents(6).greaterThan(Money.ofCents(5))).toBe(true);
    expect(Money.ofCents(5).greaterThan(Money.ofCents(5))).toBe(false);
  });

  it.each([
    [419_000, "4190.00"],
    [5, "0.05"],
    [123_456_789, "1234567.89"],
    [0, "0.00"],
  ])("formats %i cents for PayHere as %s", (cents, expected) => {
    expect(Money.ofCents(cents).toPayHereAmount()).toBe(expected);
  });

  it.each([
    [4990, 15, 4242], // 4241.5 rounds half up
    [4990, 10, 4491],
    [999, 50, 500], // 499.5 rounds half up
    [3, 50, 2], // 1.5 rounds half up
    [419_000, 20, 335_200],
    [4990, 0, 4990],
    [4990, 100, 0],
  ])("%i cents less %i%% is %i cents", (cents, pct, expected) => {
    expect(Money.ofCents(cents).applyPercentOff(pct).cents).toBe(expected);
  });

  it.each([-1, 101, 12.5, Number.NaN])("refuses a %s percent discount", (pct) => {
    expect(() => Money.ofCents(4990).applyPercentOff(pct)).toThrow(ValidationError);
  });

  it("formats for display and serialises to cents", () => {
    expect(Money.ofCents(419_000).format()).toBe("Rs 4,190.00");
    expect(JSON.stringify({ total: Money.ofCents(250) })).toBe('{"total":250}');
  });
});
