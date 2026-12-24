import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChristmasGreeting, isChristmasSeason, Snowfall } from "@/features/seasonal";
import { PromoPopup } from "@/features/home";

// Christmas 2026 on the storefront (ADR 0035). Times are UTC; Sri Lanka is UTC+05:30.
const CHRISTMAS_DAY = new Date("2026-12-25T04:30:00Z");
const LAST_MINUTE = new Date("2026-12-28T18:29:59Z"); // 28 December, 23:59:59 in Sri Lanka
const AFTER = new Date("2026-12-28T18:30:00Z"); // 29 December, 00:00 in Sri Lanka

const greeting = () => screen.queryByRole("dialog", { name: "Happy Christmas!" });
const wait = (ms = 1500) => act(() => { vi.advanceTimersByTime(ms); });

function reducedMotion(reduce: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: reduce && query.includes("reduce"), addEventListener: () => undefined, removeEventListener: () => undefined }));
}

describe("Christmas season", () => {
  it.each([
    ["23 December in Sri Lanka", "2026-12-23T18:29:59Z", false],
    ["24 December in Sri Lanka", "2026-12-23T18:30:00Z", true],
    ["Christmas Day", CHRISTMAS_DAY.toISOString(), true],
    ["the last second of 28 December", LAST_MINUTE.toISOString(), true],
    ["29 December", AFTER.toISOString(), false],
  ])("is %s: %s → %s", (_label, at, expected) => {
    expect(isChristmasSeason(Date.parse(at))).toBe(expected);
  });
});

describe("Christmas greeting", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: CHRISTMAS_DAY });
    localStorage.clear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("opens once per visitor and never again after it is closed", () => {
    const first = render(<ChristmasGreeting />);
    expect(greeting()).toBeNull();
    wait();
    expect(greeting()).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Thank you" }));
    expect(greeting()).toBeNull();
    first.unmount();

    render(<ChristmasGreeting />);
    wait(10_000);
    expect(greeting()).toBeNull();
  });

  it("closes with Esc", () => {
    render(<ChristmasGreeting />);
    wait();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(greeting()).toBeNull();
  });

  it("isn't shown after 28 December", () => {
    vi.setSystemTime(AFTER);
    render(<ChristmasGreeting />);
    wait(10_000);
    expect(greeting()).toBeNull();
  });

  it("comes first, and the home page pop-up waits until it is closed", () => {
    const popup = { kind: "new_arrivals" as const, picture: { id: "1", url: "/placeholders/sale.svg", alt: "New frames" }, buttonLabel: "New arrivals", note: "" };
    render(<><ChristmasGreeting /><PromoPopup popup={popup} products={[]} /></>);
    wait(1500);
    wait(2500);
    expect(greeting()).toBeTruthy();
    expect(screen.queryByRole("dialog", { name: "New arrivals" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Thank you" }));
    wait(4000);
    expect(screen.getByRole("dialog", { name: "New arrivals" })).toBeTruthy();
  });
});

describe("Snowfall", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: CHRISTMAS_DAY, toFake: ["Date"] });
    localStorage.clear();
    reducedMotion(false);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  const snow = (container: HTMLElement) => container.querySelector("canvas");

  it("snows over the page without catching clicks, and can be stopped and started again", () => {
    const { container } = render(<Snowfall />);
    expect(snow(container)?.getAttribute("aria-hidden")).toBe("true");
    expect(snow(container)?.className).toContain("pointer-events-none");

    fireEvent.click(screen.getByRole("button", { name: "Stop snow" }));
    expect(snow(container)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Let it snow" }));
    expect(snow(container)).not.toBeNull();
  });

  it("remembers that the visitor stopped it", () => {
    const first = render(<Snowfall />);
    fireEvent.click(screen.getByRole("button", { name: "Stop snow" }));
    first.unmount();
    const { container } = render(<Snowfall />);
    expect(snow(container)).toBeNull();
    expect(screen.getByRole("button", { name: "Let it snow" })).toBeTruthy();
  });

  it("is left out for visitors who ask for less motion", () => {
    reducedMotion(true);
    const { container } = render(<Snowfall />);
    expect(snow(container)).toBeNull();
    expect(screen.queryByRole("button", { name: /snow/ })).toBeNull();
  });

  it("stops after 28 December", () => {
    vi.setSystemTime(AFTER);
    const { container } = render(<Snowfall />);
    expect(snow(container)).toBeNull();
    expect(screen.queryByRole("button", { name: /snow/ })).toBeNull();
  });
});
