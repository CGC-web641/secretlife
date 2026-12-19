import type { CartLine } from "./cart-line";
import { photoIds, type PhotoSync } from "./photo-sync";
import { CART_KEY, CHECKOUT_DRAFT_KEY, parseCart, serialiseCart, type CartState } from "./cart-storage";

export interface CartStore {
  subscribe(listener: () => void): () => void;
  get(): CartState;
  /** Replaces the lines, saves them and gives the changed cart a new order key. */
  setLines(change: (lines: CartLine[]) => CartLine[]): void;
  /** After an order or on sign-out: forgets the cart and the checkout details in this browser. */
  clear(): void;
}

/** Storage can be missing, blocked or full; the cart then simply lives as long as the page. */
function attempt<T>(work: () => T): T | null {
  try {
    return work();
  } catch {
    return null;
  }
}

/** Saves the cart; without the photo previews if it doesn't fit, and never leaving an older cart behind. */
function save(state: CartState): void {
  const write = (previews: boolean) => attempt(() => (localStorage.setItem(CART_KEY, serialiseCart(state, Date.now(), previews)), true));
  if (state.lines.length > 0 && (write(true) ?? write(false))) return;
  attempt(() => localStorage.removeItem(CART_KEY));
}

/** The cart, kept in local storage and shared between this browser's tabs. `syncPhotos` hears about every change, so photos taken out get deleted. */
export function createCartStore(syncPhotos: PhotoSync = () => undefined): CartStore {
  const listeners = new Set<() => void>();
  const load = (): CartState => {
    const saved = parseCart(attempt(() => localStorage.getItem(CART_KEY)), Date.now());
    if (saved) return saved;
    attempt(() => localStorage.removeItem(CART_KEY)); // expired or unreadable
    return { lines: [], orderKey: crypto.randomUUID() };
  };
  let state: CartState | null = null;
  const get = (): CartState => (state ??= load());
  const replace = (next: CartState): void => {
    state = next;
    listeners.forEach((listener) => listener());
  };
  const setLines: CartStore["setLines"] = (change) => {
    const before = photoIds(get().lines);
    const next: CartState = { lines: change(get().lines), orderKey: crypto.randomUUID() };
    save(next);
    const kept = photoIds(next.lines);
    syncPhotos(kept, before.filter((id) => !kept.includes(id)));
    replace(next);
  };
  // Another tab changed the cart (`key` is null when it cleared everything).
  const onStorage = (event: StorageEvent): void => {
    if (event.key === CART_KEY || event.key === null) replace(load());
  };
  return {
    get,
    setLines,
    clear: () => {
      attempt(() => sessionStorage.removeItem(CHECKOUT_DRAFT_KEY));
      setLines(() => []);
    },
    subscribe: (listener) => {
      if (listeners.size === 0) window.addEventListener("storage", onStorage);
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) window.removeEventListener("storage", onStorage);
      };
    },
  };
}
