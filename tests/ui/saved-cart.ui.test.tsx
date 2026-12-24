import { act, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CART_KEY, CART_TTL_MS, CHECKOUT_DRAFT_KEY, SAVED_PHOTO, parseCart, serialiseCart } from "@/features/cart/cart-storage";
import { createCartStore } from "@/features/cart/cart-store";
import { AccountNav } from "@/features/customer-account";
import { cartLines, line, renderWithCart } from "./helpers";

const THUMB = "data:image/jpeg;base64,AAAA";
const photo = (over = {}) => ({ name: "a.jpg", url: "blob:test/a", uploadId: "11111111-1111-4111-8111-111111111111", lowResolution: false, ...over });
const NOW = 1_800_000_000_000;
const saved = (lines: unknown[], over = {}) => JSON.stringify({ savedAt: NOW, orderKey: "key-1", lines, ...over });

afterEach(() => vi.restoreAllMocks());

describe("saved cart", () => {
  it("is still there after a reload, showing the small preview instead of the dead blob URL", () => {
    const first = renderWithCart(<p />, [line({ photos: [photo({ thumb: THUMB })] })]);
    first.unmount();
    expect(localStorage.getItem(CART_KEY)).not.toContain("blob:");
    const [restored] = cartLines(renderWithCart(<p />).container);
    expect(restored).toMatchObject({ key: "line-1", qty: 1, photos: [{ uploadId: photo().uploadId, url: THUMB }] });
  });

  it("drops unfinished uploads and marks photos that have no preview", () => {
    const raw = serialiseCart({ orderKey: "k", lines: [line({ photoSlots: 2, photos: [photo({ uploadId: null }), photo()] })] }, NOW);
    expect(parseCart(raw, NOW)?.lines[0]?.photos).toEqual([null, photo({ url: SAVED_PHOTO })]);
  });

  it("keeps the chosen frame type through a reload", () => {
    const raw = serialiseCart({ orderKey: "k", lines: [line({ frameTypeId: "ft-glass", frameTypeName: "Glass", frameTypeCents: 50_000 })] }, NOW);
    expect(parseCart(raw, NOW)?.lines[0]).toMatchObject({ frameTypeId: "ft-glass", frameTypeName: "Glass", frameTypeCents: 50_000 });
  });

  it("reads a cart saved before frame types as having none", () => {
    const { frameTypeId, frameTypeName, frameTypeCents, ...before } = line();
    const raw = saved([before]);
    expect(parseCart(raw, NOW)?.lines[0]).toMatchObject({ frameTypeId: null, frameTypeName: null, frameTypeCents: 0 });
    expect([frameTypeId, frameTypeName, frameTypeCents]).toEqual([null, null, 0]);
  });

  it("expires 7 days after the last change", () => {
    const raw = serialiseCart({ orderKey: "k", lines: [line()] }, NOW);
    expect(parseCart(raw, NOW + CART_TTL_MS)).not.toBeNull();
    expect(parseCart(raw, NOW + CART_TTL_MS + 1)).toBeNull();
  });

  it.each([
    ["broken JSON", "{"], ["another type", "[1]"], ["no lines", saved([])], ["no order key", saved([line()], { orderKey: null })],
    ["an edited price", saved([line({ sizePriceCents: -1 })])], ["an unsafe image link", saved([line({ image: "javascript:alert(1)" })])],
    ["another site's image", saved([line({ image: "//evil.test/a.png" })])], ["a colour that isn't a colour", saved([line({ colourHex: "url(x)" })])],
  ])("ignores a saved cart with %s", (_, raw) => {
    expect(parseCart(raw, NOW)).toBeNull();
  });

  it("gives a changed cart a new order key and an unchanged one the same key", () => {
    const store = createCartStore();
    store.setLines(() => [line()]);
    const key = store.get().orderKey;
    expect(createCartStore().get().orderKey).toBe(key);
    store.setLines((lines) => lines.map((l) => ({ ...l, qty: 2 })));
    expect(store.get().orderKey).not.toBe(key);
  });

  it("follows changes made in another tab", () => {
    const { container } = renderWithCart(<p />, [line()]);
    localStorage.setItem(CART_KEY, saved([line({ qty: 3 })], { savedAt: Date.now() }));
    act(() => void window.dispatchEvent(new StorageEvent("storage", { key: CART_KEY })));
    expect(cartLines(container)[0]?.qty).toBe(3);
  });

  it("saves without previews when storage is nearly full, and leaves no older cart when it is full", () => {
    const store = createCartStore();
    const write = Storage.prototype.setItem;
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key, value) {
      if (value.includes(THUMB)) throw new DOMException("full", "QuotaExceededError");
      write.call(this, key, value);
    });
    store.setLines(() => [line({ photos: [photo({ thumb: THUMB })] })]);
    expect(createCartStore().get().lines[0]?.photos[0]?.url).toBe(SAVED_PHOTO);
    spy.mockImplementation(() => { throw new DOMException("full", "QuotaExceededError"); });
    store.setLines(() => [line({ qty: 2 })]);
    expect(store.get().lines[0]?.qty).toBe(2);
    expect(localStorage.getItem(CART_KEY)).toBeNull();
  });

  it("is forgotten on sign-out, with the checkout details", () => {
    const { container } = renderWithCart(<AccountNav logoutAction={async () => undefined} />, [line()]);
    sessionStorage.setItem(CHECKOUT_DRAFT_KEY, "{}");
    const form = screen.getByRole("button", { name: "Sign out" }).closest("form");
    if (!form) throw new Error("expected a sign-out form");
    fireEvent.submit(form);
    expect(cartLines(container)).toEqual([]);
    expect(localStorage.getItem(CART_KEY)).toBeNull();
    expect(sessionStorage.getItem(CHECKOUT_DRAFT_KEY)).toBeNull();
  });
});
