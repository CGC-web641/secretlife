import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PromoPopup } from "@/features/home";
// The fields take an uploader, which the settings page never passes, so the test imports them directly.
import { PopupFields } from "@/features/settings/components/PopupFields";
import type { PromoPopupDto, PromoPopupSetting } from "@/shared/schemas/settings";

const POPUP: PromoPopupDto = { kind: "new_arrivals", picture: { id: "1", url: "/placeholders/sale.svg", alt: "Six new frames" }, buttonLabel: "New arrivals", note: "This week only" };

const products = (n: number, discountPct: number | null = null) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, slug: `frame-${i}`, name: `Frame ${i}`, imageUrl: "/placeholders/sale.svg", discountPct }));

describe("home page pop-up (ADR 0031)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  const wait = () => act(() => { vi.advanceTimersByTime(4000); });
  const dialog = () => screen.queryByRole("dialog", { name: "New arrivals" });

  it("opens after the page has been seen, with the picture, the button and the small line", () => {
    render(<PromoPopup popup={POPUP} products={products(1)} />);
    expect(dialog()).toBeNull();
    wait();
    expect(dialog()).toBeTruthy();
    expect(screen.getByAltText("Six new frames")).toBeTruthy();
    expect(screen.getByRole("link", { name: "New arrivals" }).getAttribute("href")).toBe("/collections/new-arrivals");
    expect(screen.getByText("This week only")).toBeTruthy();
  });

  it.each([
    ["the close button", () => fireEvent.click(screen.getByRole("button", { name: "Close" }))],
    ["Esc", () => fireEvent.keyDown(document, { key: "Escape" })],
    ["the page behind it", () => fireEvent.click(dialog()?.parentElement ?? document.body)],
  ])("closes with %s and isn't shown again, until there is a new one", (_how, close) => {
    const first = render(<PromoPopup popup={POPUP} products={products(1)} />);
    wait();
    close();
    expect(dialog()).toBeNull();
    first.unmount();
    const again = render(<PromoPopup popup={POPUP} products={products(1)} />);
    wait();
    expect(dialog()).toBeNull();
    again.unmount();
    render(<PromoPopup popup={{ ...POPUP, picture: { id: "2", url: "/placeholders/sale.svg", alt: "More" } }} products={products(1)} />);
    wait();
    expect(dialog()).toBeTruthy();
  });

  it.each([1, 2, 5, 6, 9])("shows all %i products when the owner has no picture, each linked to its page", (n) => {
    render(<PromoPopup popup={{ ...POPUP, picture: null }} products={products(n)} />);
    wait();
    const links = screen.getAllByRole("link", { name: /^Frame/ });
    expect(links.map((a) => a.getAttribute("href"))).toEqual(products(n).map((p) => `/products/${p.slug}`));
    expect(screen.getByRole("link", { name: "New arrivals" })).toBeTruthy();
  });

  it("comes back when a product is added or a discount changes, but not when one goes", () => {
    const opens = (popup: PromoPopupDto, list: ReturnType<typeof products>) => {
      const view = render(<PromoPopup popup={popup} products={list} />);
      wait();
      const open = screen.queryByRole("dialog") !== null;
      view.unmount();
      return open;
    };
    const arrivals = { ...POPUP, picture: null };
    expect([2, 2, 3, 1].map((n) => opens(arrivals, products(n)))).toEqual([true, false, true, false]);
    const offers = { ...arrivals, kind: "special_offers" as const };
    expect([10, 10, 25].map((pct) => opens(offers, products(2, pct)))).toEqual([true, false, true]);
  });

  it("waits while someone is typing", () => {
    render(<><input aria-label="Email" /><PromoPopup popup={POPUP} products={products(1)} /></>);
    screen.getByLabelText("Email").focus();
    wait();
    expect(dialog()).toBeNull();
    screen.getByLabelText("Email").blur();
    wait();
    expect(dialog()).toBeTruthy();
  });
});

describe("Settings → Home page → Pop-up", () => {
  it("takes a picture, and the button follows the choice until it has its own words", async () => {
    const user = userEvent.setup();
    const changes: PromoPopupSetting[] = [];
    const uploader = { upload: vi.fn(async () => ({ uploadId: "img-1", lowResolution: false })) };
    function Harness() {
      const [popup, setPopup] = useState<PromoPopupSetting>({ enabled: false, kind: "new_arrivals", imageUploadId: null, alt: "", buttonLabel: "New arrivals", note: "" });
      return <PopupFields popup={popup} library={[]} error={undefined} uploader={uploader} onChange={(update) => setPopup((p) => { const next = update(p); changes.push(next); return next; })} />;
    }
    render(<Harness />);
    await user.click(screen.getByLabelText("Show the pop-up on the home page"));
    await user.click(screen.getByLabelText("Special offers"));
    await user.upload(screen.getByLabelText("Use my own picture instead"), new File(["x"], "sale.png", { type: "image/png" }));
    await screen.findByLabelText("Change the picture");
    expect(changes.at(-1)).toMatchObject({ enabled: true, kind: "special_offers", imageUploadId: "img-1", buttonLabel: "Special offers" });
    await user.type(screen.getByLabelText("What the picture says or shows"), "Sale");
    await user.click(screen.getByRole("button", { name: "Remove it and show the products" }));
    expect(changes.at(-1)).toMatchObject({ imageUploadId: null, alt: "" });
    await user.type(screen.getByLabelText("Button words"), "!");
    await user.click(screen.getByRole("radio", { name: "New arrivals" }));
    expect(changes.at(-1)?.buttonLabel).toBe("Special offers!");
  });
});
