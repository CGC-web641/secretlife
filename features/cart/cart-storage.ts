import { isTextField, type CartLine } from "./cart-line";
import { CART_DAYS } from "@/shared/retention";
import type { UploadedPhoto } from "@/features/uploads";

// The cart as kept in this browser (ADR 0026). Anything read back may be old or edited, so it is
// checked field by field; the server still validates and prices everything at checkout. Type guards
// instead of Zod: the cart loads on every storefront page, and this keeps Zod out of that bundle.

export const CART_KEY = "sl_cart_v1";
/** The checkout's own details (session storage). Named here so clearing the cart always clears them too. */
export const CHECKOUT_DRAFT_KEY = "sl_checkout_v1";
/** Days since the last change. Shorter than the 30-day cart cookie that owns the uploaded photos. */
export const CART_TTL_MS = CART_DAYS * 24 * 60 * 60 * 1000;
const MAX_LINES = 50;

/** Shown for a saved photo that has no preview (for example HEIC, which most browsers can't draw). */
export const SAVED_PHOTO = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 50"><rect width="40" height="50" fill="#f3efe9"/><path d="M12 26l6 6 11-13" fill="none" stroke="#111" stroke-width="2.5"/></svg>')}`;

export interface CartState {
  readonly lines: CartLine[];
  /**
   * The order's idempotency key. It belongs to these exact lines: the same cart submitted twice
   * (a refresh while ordering, a second tab) is one order, and a changed cart is a new one.
   */
  readonly orderKey: string;
}

type Fields = Readonly<Record<string, unknown>>;
const isObject = (v: unknown): v is Fields => typeof v === "object" && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === "string" && v.length <= 2000;
const isCents = (v: unknown): v is number => Number.isSafeInteger(v) && Number(v) >= 0;
const isCount = (v: unknown, min: number, max: number): v is number => Number.isInteger(v) && Number(v) >= min && Number(v) <= max;
/** Same-site paths and https only, so a saved value can never become another kind of link. */
const isImageUrl = (v: unknown): v is string => isText(v) && (v === "" || /^\/(?!\/)/.test(v) || v.startsWith("https://"));

/** Only finished uploads are kept: a `blob:` preview dies with the page, so the small one is shown. */
function savePhoto(photo: UploadedPhoto | null, previews: boolean): Omit<UploadedPhoto, "url"> | null {
  if (!photo?.uploadId) return null;
  return { name: photo.name, uploadId: photo.uploadId, lowResolution: photo.lowResolution, ...(previews && photo.thumb ? { thumb: photo.thumb } : {}) };
}

function readPhoto(v: unknown): UploadedPhoto | null {
  if (!isObject(v) || !isText(v["name"]) || !isText(v["uploadId"])) return null;
  const raw = v["thumb"];
  const thumb = typeof raw === "string" && raw.length < 60_000 && raw.startsWith("data:image/jpeg;base64,") ? raw : null;
  return { name: v["name"], uploadId: v["uploadId"], lowResolution: v["lowResolution"] === true, url: thumb ?? SAVED_PHOTO, ...(thumb ? { thumb } : {}) };
}

const TEXTS = ["key", "productId", "sizeId", "colourId", "slug", "name", "sizeLabel", "colourName"] as const;

function hasLineShape(v: Fields): boolean {
  return TEXTS.every((field) => isText(v[field])) && isImageUrl(v["image"])
    && typeof v["colourHex"] === "string" && /^#[0-9a-f]{3,8}$/i.test(v["colourHex"])
    && (v["kind"] === "personalised" || v["kind"] === "wall_art")
    && isCents(v["sizePriceCents"]) && isCents(v["colourSurchargeCents"])
    && (v["discountPct"] === null || isCount(v["discountPct"], 1, 90))
    && isCount(v["qty"], 1, 99) && isCount(v["photoSlots"], 0, 40);
}

/** A cart saved before frame types existed has none: the line keeps no frame type and no price for one. */
function readFrameType(v: Fields): Pick<CartLine, "frameTypeId" | "frameTypeName" | "frameTypeCents"> {
  const id = v["frameTypeId"];
  const name = v["frameTypeName"];
  const cents = v["frameTypeCents"];
  if (!isText(id) || !isText(name) || !isCents(cents)) return { frameTypeId: null, frameTypeName: null, frameTypeCents: 0 };
  return { frameTypeId: id, frameTypeName: name, frameTypeCents: cents };
}

function readLine(v: unknown): CartLine | null {
  if (!isObject(v) || !hasLineShape(v)) return null;
  const line = v as unknown as CartLine;
  const saved: readonly unknown[] = Array.isArray(v["photos"]) ? v["photos"] : [];
  const texts = isObject(v["personalisation"]) ? v["personalisation"] : {};
  return {
    key: line.key, productId: line.productId, sizeId: line.sizeId, colourId: line.colourId, slug: line.slug, name: line.name, image: line.image,
    kind: line.kind, sizeLabel: line.sizeLabel, colourName: line.colourName, colourHex: line.colourHex, sizePriceCents: line.sizePriceCents,
    colourSurchargeCents: line.colourSurchargeCents, ...readFrameType(v), discountPct: line.discountPct, qty: line.qty, photoSlots: line.photoSlots,
    textFields: Array.isArray(v["textFields"]) ? v["textFields"].filter(isTextField) : [],
    photos: Array.from({ length: line.photoSlots }, (_, i) => readPhoto(saved[i])),
    personalisation: Object.fromEntries(Object.entries(texts).filter(([field, text]) => isTextField(field) && isText(text))),
    ...(isText(v["instructions"]) ? { instructions: v["instructions"] } : {}),
  };
}

export function serialiseCart(state: CartState, now: number, previews = true): string {
  return JSON.stringify({ savedAt: now, orderKey: state.orderKey, lines: state.lines.map((l) => ({ ...l, photos: l.photos.map((p) => savePhoto(p, previews)) })) });
}

/** The saved cart, or null when there is none, it's older than 7 days, or it can't be read. */
export function parseCart(raw: string | null, now: number): CartState | null {
  if (!raw) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObject(data) || typeof data["savedAt"] !== "number" || now - data["savedAt"] > CART_TTL_MS) return null;
  if (!Array.isArray(data["lines"]) || !isText(data["orderKey"])) return null;
  const lines = data["lines"].slice(0, MAX_LINES).map(readLine).filter((l) => l !== null);
  return lines.length > 0 ? { lines, orderKey: data["orderKey"] } : null;
}
