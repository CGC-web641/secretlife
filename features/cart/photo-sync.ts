import type { CartLine } from "./cart-line";

/** Tells the server which uploaded photos the cart still holds and which were taken out of it. */
export type PhotoSync = (keep: readonly string[], discard: readonly string[]) => void;

const MAX_IDS = 200; // the server's limit per list
/** Without a removal, telling the server once an hour is enough to keep the photos (it adds that hour). */
const KEEP_EVERY_MS = 60 * 60 * 1000;

export const photoIds = (lines: readonly CartLine[]): string[] =>
  [...new Set(lines.flatMap((line) => line.photos.flatMap((photo) => (photo?.uploadId ? [photo.uploadId] : []))))];

/**
 * Sends changes one after another, so a photo removed and put back ends up kept. `keepalive` lets
 * the last one finish while the page is closing (sign-out). A lost request is harmless: photos
 * nobody asks to keep are deleted when the cart would have expired.
 */
export function createPhotoSync(now: () => number = Date.now): PhotoSync {
  let queue: Promise<unknown> = Promise.resolve();
  let last = { ids: "", at: 0 };
  return (keep, discard) => {
    const ids = keep.join();
    const unchanged = ids === last.ids && now() - last.at < KEEP_EVERY_MS;
    if (discard.length === 0 && (keep.length === 0 || unchanged)) return;
    last = { ids, at: now() };
    const body = JSON.stringify({ keep: keep.slice(0, MAX_IDS), discard: discard.slice(0, MAX_IDS) });
    const send = () => fetch("/api/uploads/cart", { method: "POST", headers: { "content-type": "application/json" }, credentials: "same-origin", keepalive: true, body }).catch(() => undefined);
    queue = queue.then(send);
  };
}
