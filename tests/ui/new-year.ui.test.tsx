import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NewYearPopup } from "@/features/seasonal";
import { PromoPopup } from "@/features/home";
import { CartDrawer } from "@/features/cart";
import { renderWithCart } from "./helpers";

// New Year 2027 on the storefront (ADR 0039). Times are UTC; Sri Lanka is UTC+05:30.
const NEW_YEAR_DAY = new Date("2027-01-01T04:30:00Z");

const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

/** Like every storefront page: the cart drawer is always there, closed (inert) until it is opened. */
const onStorefront = (ui: React.ReactNode) => renderWithCart(<><CartDrawer delivery={{ feeCents: 40_000, freeThresholdCents: 1_500_000 }} />{ui}</>);

/**
 * jsdom has <dialog> but not showModal()/close(). The browser's behaviour, as far as the pop-up
 * uses it: open sets `open`, close removes it and fires `close`, and Esc closes the open modal.
 */
function installDialog(): () => void {
  const proto = HTMLDialogElement.prototype;
  const saved = { showModal: proto.showModal, close: proto.close };
  proto.showModal = function showModal(this: HTMLDialogElement) { this.open = true; };
  proto.close = function close(this: HTMLDialogElement) {
    if (!this.open) return;
    this.open = false;
    this.dispatchEvent(new Event("close"));
  };
  const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") document.querySelector<HTMLDialogElement>("dialog[open]")?.close(); };
  document.addEventListener("keydown", onKey);
  return () => {
    Object.assign(proto, saved);
    document.removeEventListener("keydown", onKey);
  };
}

/** jsdom draws nothing: a canvas context that accepts every call and counts the drawn frames. */
function installCanvas() {
  const clearRect = vi.fn();
  const noop = () => undefined;
  const ctx = {
    clearRect, setTransform: noop, save: noop, restore: noop, beginPath: noop, rect: noop, clip: noop, moveTo: noop,
    lineTo: noop, stroke: noop, fillRect: noop, createRadialGradient: () => ({ addColorStop: noop }),
  };
  const getContext = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(() => ctx as unknown as RenderingContext);
  vi.stubGlobal("ResizeObserver", class { observe = noop; disconnect = noop; unobserve = noop; });
  return { getContext, frames: () => clearRect.mock.calls.length };
}

/** The device's reduced-motion setting; `turnOn` is the visitor switching it on mid-visit. */
function reducedMotion(reduce: boolean) {
  const listeners = new Set<() => void>();
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: reduce && query.includes("reduce"),
    addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
  }));
  return { turnOn: () => listeners.forEach((listener) => listener()) };
}

let uninstall = (): void => undefined;
let canvas: ReturnType<typeof installCanvas>;
beforeEach(() => {
  vi.useFakeTimers({ now: NEW_YEAR_DAY });
  localStorage.clear();
  uninstall = installDialog();
  canvas = installCanvas();
  reducedMotion(false);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  uninstall();
});
const popup = () => document.querySelector("dialog");
const isOpen = () => popup()?.open === true;
const sayThanks = () => fireEvent.click(screen.getByRole("button", { name: "Thank you" }));

describe("New Year pop-up", () => {
  it("opens on 1 January with the designer's message and pictures", () => {
    render(<NewYearPopup />);
    expect(isOpen()).toBe(true);
    expect(screen.getByRole("heading", { name: "Happy New Year" }).id).toBe(popup()?.getAttribute("aria-labelledby"));
    expect(screen.getByText(/From all of us at Secret Life/)).toBeTruthy();
    expect(popup()?.querySelector("img")?.getAttribute("src")).toBe("/new-year/new-year-portrait.svg");
    expect(popup()?.querySelector("source")?.getAttribute("srcset")).toBe("/new-year/new-year-landscape.svg");
  });

  it.each([
    ["the last second of 31 December", "2026-12-31T18:29:59Z", false],
    ["the first second of 1 January", "2026-12-31T18:30:00Z", true],
    ["4 January", "2027-01-04T04:30:00Z", true],
    ["the last second of 7 January", "2027-01-07T18:29:59Z", true],
    ["8 January", "2027-01-07T18:30:00Z", false],
  ])("follows the first week of the year, Sri Lanka time: %s (%s) → %s", (_label, at, expected) => {
    vi.setSystemTime(new Date(at));
    render(<NewYearPopup />);
    expect(isOpen()).toBe(expected);
  });

  it.each([
    ["Thank you", sayThanks],
    ["the X", () => fireEvent.click(screen.getByRole("button", { name: "Close" }))],
    ["Esc", () => fireEvent.keyDown(document, { key: "Escape" })],
    ["a click outside the card", () => fireEvent.click(popup() ?? document.body)],
  ])("closes with %s and doesn't open again after a reload", (_how, close) => {
    const first = render(<NewYearPopup />);
    close();
    expect(isOpen()).toBe(false);
    first.unmount();

    render(<NewYearPopup />);
    expect(isOpen()).toBe(false);
  });

  it("stays open when the card itself is clicked", () => {
    render(<NewYearPopup />);
    fireEvent.click(screen.getByText(/From all of us at Secret Life/));
    expect(isOpen()).toBe(true);
  });

  it("opens on a storefront page, where the closed cart drawer is always present", () => {
    onStorefront(<NewYearPopup />);
    expect(isOpen()).toBe(true);
  });

  it("comes first, and the home page pop-up waits until it is closed", () => {
    const promo = { kind: "new_arrivals" as const, picture: { id: "1", url: "/placeholders/sale.svg", alt: "New frames" }, buttonLabel: "New arrivals", note: "" };
    onStorefront(<><NewYearPopup /><PromoPopup popup={promo} products={[]} /></>);
    wait(4000);
    wait(4000);
    expect(isOpen()).toBe(true);
    expect(screen.queryByRole("dialog", { name: "New arrivals" })).toBeNull();
    sayThanks();
    wait(4000);
    expect(screen.getByRole("dialog", { name: "New arrivals" })).toBeTruthy();
  });
});

describe("New Year fireworks", () => {
  /** True when frames are still being drawn. */
  const isMoving = () => {
    const before = canvas.frames();
    wait(500);
    return canvas.frames() > before;
  };

  it("play behind the card and in the picture, hidden from assistive technology", () => {
    render(<NewYearPopup />);
    expect([...document.querySelectorAll("canvas")].map((c) => c.getAttribute("aria-hidden"))).toEqual(["true", "true"]);
    expect(isMoving()).toBe(true);
  });

  it("launch for 12 seconds, then fade out while the message stays", () => {
    render(<NewYearPopup />);
    wait(11_000);
    expect(isMoving()).toBe(true);
    wait(6000);
    expect(isMoving()).toBe(false);
    expect(isOpen()).toBe(true);
  });

  it("stop as soon as the pop-up is closed", () => {
    render(<NewYearPopup />);
    expect(isMoving()).toBe(true);
    sayThanks();
    expect(isMoving()).toBe(false);
  });

  it("stop when the page is left", () => {
    const { unmount } = render(<NewYearPopup />);
    expect(isMoving()).toBe(true);
    unmount();
    expect(isMoving()).toBe(false);
  });

  it("never start for visitors who ask for less motion, who still get the message", () => {
    reducedMotion(true);
    render(<NewYearPopup />);
    expect(isOpen()).toBe(true);
    expect(canvas.getContext).not.toHaveBeenCalled();
  });

  it("stop when the visitor turns on reduced motion", () => {
    const motion = reducedMotion(false);
    render(<NewYearPopup />);
    expect(isMoving()).toBe(true);
    motion.turnOn();
    expect(isMoving()).toBe(false);
  });

  it("don't start outside the season", () => {
    vi.setSystemTime(new Date("2027-01-08T04:30:00Z"));
    render(<NewYearPopup />);
    expect(canvas.getContext).not.toHaveBeenCalled();
  });
});
