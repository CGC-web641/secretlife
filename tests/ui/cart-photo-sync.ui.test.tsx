import { afterEach, describe, expect, it, vi } from "vitest";
import { createCartStore } from "@/features/cart/cart-store";
import { createPhotoSync, type PhotoSync } from "@/features/cart/photo-sync";
import { INFO_PAGES } from "@/features/info-pages/content";
import { line } from "./helpers";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const withPhoto = (key: string, uploadId: string) => line({ key, photos: [{ name: "a.jpg", url: "blob:x", uploadId, lowResolution: false }] });
afterEach(() => vi.unstubAllGlobals());

describe("telling the server which cart photos to keep", () => {
  it("reports photos taken out, and all of them when the cart is cleared", () => {
    const sync = vi.fn<PhotoSync>();
    const store = createCartStore(sync);
    store.setLines(() => [withPhoto("a", A), withPhoto("b", B)]);
    store.setLines((lines) => lines.filter((l) => l.key !== "a"));
    store.clear();
    expect(sync.mock.calls).toEqual([[[A, B], []], [[B], [A]], [[], [B]]]);
  });

  it("keeps a photo another line still uses", () => {
    const sync = vi.fn<PhotoSync>();
    const store = createCartStore(sync);
    store.setLines(() => [withPhoto("a", A), withPhoto("b", A)]);
    store.setLines((lines) => lines.slice(1));
    expect(sync).toHaveBeenLastCalledWith([A], []);
  });

  it("sends removals at once, in order, and an unchanged cart at most once an hour", async () => {
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);
    let now = 0;
    const sync = createPhotoSync(() => now);
    sync([], []); // wall art only: nothing to report
    sync([A], []);
    sync([A], []); // typing a note changes the cart on every key press
    sync([], [A]);
    sync([A], []);
    now = 60 * 60 * 1000;
    sync([A], []);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(4));
    expect(fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init.body)))).toEqual([{ keep: [A], discard: [] }, { keep: [], discard: [A] }, { keep: [A], discard: [] }, { keep: [A], discard: [] }]);
    expect(fetchMock).toHaveBeenCalledWith("/api/uploads/cart", expect.objectContaining({ method: "POST", keepalive: true }));
  });
});

it("the privacy notice states the periods we apply", () => {
  const text = INFO_PAGES["privacy"]?.body.join("\n");
  expect(text).toContain("within 15 days after your order ships, or 7 days after it is cancelled");
  expect(text).toContain("untouched for 7 days");
  expect(text).toContain("bank-transfer slips for 1 year");
  expect(text).not.toContain("90 days");
});
