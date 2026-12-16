import { describe, expect, it } from "vitest";
import { ValidationError } from "@/server/lib/errors";
import { percentChange, ratePct, resolvePeriod, sharesOf } from "@/server/modules/dashboard/domain/period";

// 00:30 on 1 March 2026 in Colombo is still 28 February in UTC.
const JUST_AFTER_MIDNIGHT = new Date("2026-02-28T19:00:00.000Z");

describe("resolvePeriod", () => {
  it("uses the Colombo date for today, not the UTC one", () => {
    const period = resolvePeriod({ range: "7d" }, JUST_AFTER_MIDNIGHT);
    expect(period.dto).toMatchObject({ from: "2026-02-23", to: "2026-03-01", previousFrom: "2026-02-16", previousTo: "2026-02-22" });
  });

  it("turns Colombo dates into half-open UTC instants", () => {
    const period = resolvePeriod({ range: "custom", from: "2026-03-01", to: "2026-03-01" }, JUST_AFTER_MIDNIGHT);
    expect(period.current.from.toISOString()).toBe("2026-02-28T18:30:00.000Z");
    expect(period.current.to.toISOString()).toBe("2026-03-01T18:30:00.000Z");
    expect(period.dates).toEqual(["2026-03-01"]);
  });

  it("starts the month on the 1st and spans 30 days for 30d", () => {
    expect(resolvePeriod({ range: "month" }, JUST_AFTER_MIDNIGHT).dto).toMatchObject({ from: "2026-03-01", days: 1 });
    expect(resolvePeriod({ range: "30d" }, JUST_AFTER_MIDNIGHT).dates).toHaveLength(30);
  });

  it("refuses a custom range without dates, reversed, or longer than a year", () => {
    expect(() => resolvePeriod({ range: "custom" }, JUST_AFTER_MIDNIGHT)).toThrow(ValidationError);
    expect(() => resolvePeriod({ range: "custom", from: "2026-03-02", to: "2026-03-01" }, JUST_AFTER_MIDNIGHT)).toThrow(ValidationError);
    expect(() => resolvePeriod({ range: "custom", from: "2025-01-01", to: "2026-03-01" }, JUST_AFTER_MIDNIGHT)).toThrow(ValidationError);
    expect(resolvePeriod({ range: "custom", from: "2024-01-01", to: "2024-12-31" }, JUST_AFTER_MIDNIGHT).dto.days).toBe(366);
  });
});

describe("percentages", () => {
  it("rounds change to one decimal and is null without a base", () => {
    expect(percentChange(150, 100)).toBe(50);
    expect(percentChange(1, 3)).toBe(-66.7);
    expect(percentChange(5, 0)).toBeNull();
  });

  it("gives shares that add up to exactly 100", () => {
    expect(sharesOf([1, 1, 1])).toEqual([33.4, 33.3, 33.3]);
    expect(sharesOf([2, 1])).toEqual([66.7, 33.3]);
    expect(sharesOf([0, 0])).toEqual([0, 0]);
    const shares = sharesOf([7, 13, 29, 1]);
    expect(shares.reduce((a, n) => a + n * 10, 0)).toBe(1000);
  });

  it("gives a rate or null", () => {
    expect(ratePct(1, 2)).toBe(50);
    expect(ratePct(0, 0)).toBeNull();
  });
});
