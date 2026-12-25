import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChristmasPopup, isChristmasSeason, Snowfall } from "@/features/seasonal";
import { PromoPopup } from "@/features/home";
import { CartDrawer } from "@/features/cart";
import { renderWithCart } from "./helpers";

// Christmas 2026 on the storefront (ADR 0035). Times are UTC; Sri Lanka is UTC+05:30.
const CHRISTMAS_DAY = new Date("2026-12-25T04:30:00Z");
const LAST_MINUTE = new Date("2026-12-28T18:29:59Z"); // 28 December, 23:59:59 in Sri Lanka
const AFTER = new Date("2026-12-28T18:30:00Z"); // 29 December, 00:00 in Sri Lanka

const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

/** Like every storefront page: the cart drawer is always there, closed (inert) until it is opened. */
const onStorefront = (ui: React.ReactNode) => renderWithCart(<><CartDrawer delivery={{ feeCents: 40_000, freeThresholdCents: 1_500_000 }} />{ui}</>);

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

describe("Christmas pop-up", () => {
  let uninstall = (): void => undefined;
  beforeEach(() => {
    vi.useFakeTimers({ now: CHRISTMAS_DAY });
    localStorage.clear();
    uninstall = installDialog();
  });
  afterEach(() => {
    vi.useRealTimers();
    uninstall();
  });
  const popup = () => document.querySelector("dialog");
  const isOpen = () => popup()?.open === true;

  it("opens on Christmas Day with the designer's message and pictures", () => {
    render(<ChristmasPopup />);
    expect(isOpen()).toBe(true);
    expect(screen.getByRole("heading", { name: "Merry Christmas" }).id).toBe(popup()?.getAttribute("aria-labelledby"));
    expect(screen.getByText(/From all of us at Secret Life/)).toBeTruthy();
    expect(popup()?.querySelector("img")?.getAttribute("src")).toBe("/christmas/christmas-portrait.svg");
    expect(popup()?.querySelector("source")?.getAttribute("srcset")).toBe("/christmas/christmas-landscape.svg");
  });

  it.each([
    ["Thank you", () => fireEvent.click(screen.getByRole("button", { name: "Thank you" }))],
    ["the X", () => fireEvent.click(screen.getByRole("button", { name: "Close" }))],
    ["Esc", () => fireEvent.keyDown(document, { key: "Escape" })],
    ["a click outside the card", () => fireEvent.click(popup() ?? document.body)],
  ])("closes with %s and doesn't open again after a reload", (_how, close) => {
    const first = render(<ChristmasPopup />);
    close();
    expect(isOpen()).toBe(false);
    first.unmount();

    render(<ChristmasPopup />);
    expect(isOpen()).toBe(false);
  });

  it("stays open when the card itself is clicked", () => {
    render(<ChristmasPopup />);
    fireEvent.click(screen.getByText(/From all of us at Secret Life/));
    expect(isOpen()).toBe(true);
  });

  it("opens on a storefront page, where the closed cart drawer is always present", () => {
    onStorefront(<ChristmasPopup />);
    expect(isOpen()).toBe(true);
  });

  it.each([
    ["23 December", "2026-12-23T18:29:59Z"],
    ["27 December", "2026-12-27T04:30:00Z"],
    ["29 December", AFTER.toISOString()],
  ])("follows the season window on %s", (label, at) => {
    vi.setSystemTime(new Date(at));
    render(<ChristmasPopup />);
    // The season runs to the end of 28 December (Sri Lanka time), like the snow.
    expect(isOpen()).toBe(label === "27 December");
  });

  it("comes first, and the home page pop-up waits until it is closed", () => {
    const promo = { kind: "new_arrivals" as const, picture: { id: "1", url: "/placeholders/sale.svg", alt: "New frames" }, buttonLabel: "New arrivals", note: "" };
    onStorefront(<><ChristmasPopup /><PromoPopup popup={promo} products={[]} /></>);
    wait(4000);
    wait(4000);
    expect(isOpen()).toBe(true);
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
