// Christmas 2026 on the storefront: falling snow and a one-time greeting (ADR 0035).
// Both switch themselves off after 28 December, Sri Lanka time; the code can be removed after that.

/** 24 December 2026, 00:00 in Sri Lanka (UTC+05:30). */
export const CHRISTMAS_STARTS = Date.UTC(2026, 11, 23, 18, 30);
/** The end of 28 December 2026 in Sri Lanka: 29 December, 00:00 (UTC+05:30). */
export const CHRISTMAS_ENDS = Date.UTC(2026, 11, 28, 18, 30);

/** True from 24 December until the end of 28 December, Sri Lanka time. */
export const isChristmasSeason = (now: number): boolean => now >= CHRISTMAS_STARTS && now < CHRISTMAS_ENDS;

/** This browser has seen the greeting (it shows once per visitor). */
export const GREETING_SEEN_KEY = "secretlife:christmas-2026-greeting";
/** The visitor stopped the snow (WCAG 2.2.2: moving content can be stopped). */
export const SNOW_OFF_KEY = "secretlife:christmas-2026-snow-off";

export function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

export function writeFlag(key: string, on: boolean): void {
  try {
    if (on) localStorage.setItem(key, "1");
    else localStorage.removeItem(key);
  } catch {
    // Storage blocked: the choice lasts for this page only.
  }
}
