import { describe, expect, it } from "vitest";
import { addDaysToIsoDate, isIsoDate, toColomboDate } from "@/server/lib/time";

describe("toColomboDate", () => {
  it("uses the Colombo calendar day, not UTC (UTC+5:30)", () => {
    // 20:00 UTC on 31 Dec is 01:30 on 1 Jan in Colombo.
    expect(toColomboDate(new Date("2026-12-31T20:00:00Z"))).toBe("2027-01-01");
    expect(toColomboDate(new Date("2026-12-31T18:00:00Z"))).toBe("2026-12-31");
  });
});

describe("isIsoDate", () => {
  it.each(["2026-02-28", "2028-02-29"])("accepts %s", (value) => {
    expect(isIsoDate(value)).toBe(true);
  });

  it.each(["2026-02-29", "2026-13-01", "26-01-01", "2026-1-1", "tomorrow"])("rejects %s", (value) => {
    expect(isIsoDate(value)).toBe(false);
  });
});

describe("addDaysToIsoDate", () => {
  it("crosses month and year boundaries", () => {
    expect(addDaysToIsoDate("2026-12-30", 3)).toBe("2027-01-02");
    expect(addDaysToIsoDate("2026-03-01", -1)).toBe("2026-02-28");
  });
});
