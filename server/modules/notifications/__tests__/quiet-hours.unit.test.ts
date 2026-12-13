import { describe, expect, it } from "vitest";
import { afterFailure, BACKOFF_MS, MAX_ATTEMPTS, quietHoursEnd } from "../domain/schedule";

// Colombo is UTC+05:30: 22:00 Colombo = 16:30 UTC, 07:00 Colombo = 01:30 UTC.

describe("quiet hours (22:00–07:00 Asia/Colombo)", () => {
  it("holds a message queued at 23:30 until 07:00 the next morning", () => {
    expect(quietHoursEnd(new Date("2026-12-10T18:00:00.000Z"))).toEqual(new Date("2026-12-11T01:30:00.000Z"));
  });

  it("holds a message queued after midnight until 07:00 the same morning", () => {
    expect(quietHoursEnd(new Date("2026-12-10T20:00:00.000Z"))).toEqual(new Date("2026-12-11T01:30:00.000Z"));
  });

  it("starts exactly at 22:00 and ends exactly at 07:00", () => {
    expect(quietHoursEnd(new Date("2026-12-10T16:29:59.999Z"))).toBeNull();
    expect(quietHoursEnd(new Date("2026-12-10T16:30:00.000Z"))).toEqual(new Date("2026-12-11T01:30:00.000Z"));
    expect(quietHoursEnd(new Date("2026-12-11T01:29:59.999Z"))).toEqual(new Date("2026-12-11T01:30:00.000Z"));
    expect(quietHoursEnd(new Date("2026-12-11T01:30:00.000Z"))).toBeNull();
  });

  it("lets daytime messages go", () => {
    expect(quietHoursEnd(new Date("2026-12-10T04:30:00.000Z"))).toBeNull();
  });

  it("crosses a month end", () => {
    expect(quietHoursEnd(new Date("2026-12-31T18:00:00.000Z"))).toEqual(new Date("2027-01-01T01:30:00.000Z"));
  });
});

describe("backoff", () => {
  it("waits 1 m, 5 m, 30 m, 2 h, 12 h, and gives up on the 6th failure", () => {
    const now = new Date("2026-12-10T04:30:00.000Z");
    expect(BACKOFF_MS.map((_, i) => afterFailure(i + 1, now))).toEqual(
      [60_000, 300_000, 1_800_000, 7_200_000, 43_200_000].map((ms) => ({ status: "pending", nextAttemptAt: new Date(now.getTime() + ms) })),
    );
    expect(MAX_ATTEMPTS).toBe(6);
    expect(afterFailure(6, now)).toEqual({ status: "dead" });
  });
});
