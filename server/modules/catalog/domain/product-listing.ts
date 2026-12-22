import "server-only";
import { z } from "zod";
import { base64UrlDecode, base64UrlEncode } from "@/server/lib/crypto";
import { ValidationError } from "@/server/lib/errors";
import { fromPrice } from "@/server/modules/pricing";
import type { ProductSort, SpecialCollection } from "@/shared/catalog";
import type { ProductCardRecord } from "../ports";

export const DEFAULT_LIST_LIMIT = 24;
export const MAX_LIST_LIMIT = 48;

/** A discount counts while it has no end date or the end date is still ahead. */
export function liveDiscount(card: { readonly discountPct: number | null; readonly discountEndsAt: Date | null }, now: Date): number | null {
  if (card.discountPct === null) return null;
  if (card.discountEndsAt !== null && card.discountEndsAt.getTime() <= now.getTime()) return null;
  return card.discountPct;
}

export type Purchasable = ProductCardRecord & { readonly fromPriceCents: number };

/**
 * A card's "From" price before and after its live discount: the cheapest active size plus the
 * cheapest active colour surcharge, priced by the pricing engine.
 */
export function cardPrices(card: Purchasable, now: Date): { readonly baseCents: number; readonly saleCents: number } {
  const surcharge = card.minSurchargeCents ?? 0;
  return { baseCents: fromPrice([card.fromPriceCents], surcharge, null), saleCents: fromPrice([card.fromPriceCents], surcharge, liveDiscount(card, now)) };
}
type Key = readonly (number | string)[];

/** What a special collection's filter may look at besides the card. */
interface FilterContext {
  readonly now: Date;
  /** The visible occasion categories (Birthday, Wedding…): Personalised lists what's in them. */
  readonly occasionIds: ReadonlySet<string>;
}

const SPECIAL_FILTERS: Record<SpecialCollection, (card: Purchasable, ctx: FilterContext) => boolean> = {
  "new-arrivals": (card) => card.isNew,
  "special-offers": (card, { now }) => liveDiscount(card, now) !== null,
  // Every frame for an occasion, wall art included, plus personalised frames not filed under one yet.
  personalised: (card, { occasionIds }) => card.kind === "personalised" || card.categoryIds.some((id) => occasionIds.has(id)),
  "wall-art": (card) => card.kind === "wall_art",
};

/**
 * Sort keys, compared left to right; `desc` flips a position. Every key ends with the id, so the
 * order is total and a cursor pins an exact position even when prices tie.
 */
const SORTS: Record<ProductSort, { readonly key: (card: Purchasable, now: Date) => Key; readonly desc: readonly boolean[] }> = {
  featured: { key: (c) => [c.sort, c.id], desc: [false, false] },
  newest: { key: (c) => [c.createdAt.getTime(), c.id], desc: [true, true] },
  price_asc: { key: (c, now) => [cardPrices(c, now).saleCents, c.sort, c.id], desc: [false, false, false] },
  price_desc: { key: (c, now) => [cardPrices(c, now).saleCents, c.sort, c.id], desc: [true, false, false] },
};

function compareKeys(a: Key, b: Key, desc: readonly boolean[]): number {
  for (const [i, left] of a.entries()) {
    const right = b[i];
    if (right === undefined || left === right) continue;
    const order = left < right ? -1 : 1;
    return desc[i] ? -order : order;
  }
  return 0;
}

const CursorSchema = z.strictObject({ s: z.enum(["featured", "newest", "price_asc", "price_desc"]), k: z.array(z.union([z.number(), z.string()])).min(2).max(3) });

function encodeCursor(sort: ProductSort, key: Key): string {
  return base64UrlEncode(new TextEncoder().encode(JSON.stringify({ s: sort, k: key })));
}

function decodeCursor(raw: string, sort: ProductSort): Key {
  const invalid = new ValidationError("That page link is no longer valid.");
  const bytes = base64UrlDecode(raw);
  if (!bytes) throw invalid;
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw invalid;
  }
  const result = CursorSchema.safeParse(parsed);
  if (!result.success || result.data.s !== sort) throw invalid;
  return result.data.k;
}

export interface ListingQuery {
  readonly categoryId?: string | undefined;
  readonly special?: SpecialCollection | undefined;
  /** Needed for the Personalised collection; without it only personalised frames match. */
  readonly occasionIds?: ReadonlySet<string> | undefined;
  readonly sort: ProductSort;
  readonly cursor?: string | undefined;
  readonly limit: number;
  readonly now: Date;
}

/**
 * Filters, sorts and pages the active catalogue (keyset cursor: stable when products are added
 * or removed between pages). Products without an active size are never listed. "Featured" on
 * New Arrivals means newest first.
 */
export function listProducts(cards: readonly ProductCardRecord[], q: ListingQuery): { items: Purchasable[]; nextCursor: string | null } {
  const sort: ProductSort = q.special === "new-arrivals" && q.sort === "featured" ? "newest" : q.sort;
  const { key, desc } = SORTS[sort];
  const special = q.special ? SPECIAL_FILTERS[q.special] : null;
  const ctx: FilterContext = { now: q.now, occasionIds: q.occasionIds ?? new Set() };
  const matching = cards
    .filter((c): c is Purchasable => c.fromPriceCents !== null)
    .filter((c) => (q.categoryId ? c.categoryIds.includes(q.categoryId) : true))
    .filter((c) => (special ? special(c, ctx) : true))
    .sort((a, b) => compareKeys(key(a, q.now), key(b, q.now), desc));
  const after = q.cursor ? decodeCursor(q.cursor, q.sort) : null;
  const rest = after ? matching.filter((c) => compareKeys(key(c, q.now), after, desc) > 0) : matching;
  const items = rest.slice(0, q.limit);
  const last = items.at(-1);
  return { items, nextCursor: rest.length > q.limit && last ? encodeCursor(q.sort, key(last, q.now)) : null };
}
