import type { CartLine } from "@/features/cart";
import type { UploadedPhoto } from "@/features/uploads";
import { sizeDims, type FrameColourDto, type ProductDto, type ProductSizeDto, type TextField } from "@/shared/catalog";

// One item on the product page: a quantity of N shows N of these, each with its own size, colour,
// frame type and personalisation, and each becomes its own cart line (ADR 0034).

export interface ItemChoice {
  readonly sizeId: string;
  readonly colourId: string;
  /** The customer's pick; replaced by the first type offered at the size when it isn't offered there. */
  readonly frameTypeId: string | null;
  readonly photos: readonly (UploadedPhoto | null)[];
  readonly text: Partial<Record<TextField, string>>;
  readonly instructions: string;
}

export interface FrameTypeOption {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly priceCents: number;
}

export interface ResolvedItem {
  readonly size: ProductSizeDto;
  readonly colour: FrameColourDto;
  /** Null only when the product offers no frame types. */
  readonly frameType: FrameTypeOption | null;
}

type Product = Pick<ProductDto, "sizes" | "colours" | "frameTypes" | "photoSlots">;

/** The product's frame types priced at this size, in the owner's order. */
export function frameTypesAt(product: Pick<ProductDto, "frameTypes">, sizeId: string): FrameTypeOption[] {
  return product.frameTypes.flatMap((t) => {
    const price = t.prices.find((p) => p.sizeId === sizeId);
    return price ? [{ id: t.id, name: t.name, description: t.description, priceCents: price.priceCents }] : [];
  });
}

/** The item's size, colour and frame type, or null when one of them can't be bought. */
export function resolveItem(product: Product, choice: ItemChoice): ResolvedItem | null {
  const size = product.sizes.find((s) => s.id === choice.sizeId);
  const colour = product.colours.find((c) => c.id === choice.colourId);
  if (!size || !colour) return null;
  if (product.frameTypes.length === 0) return { size, colour, frameType: null };
  const offered = frameTypesAt(product, size.id);
  const frameType = offered.find((t) => t.id === choice.frameTypeId) ?? offered[0];
  return frameType ? { size, colour, frameType } : null;
}

/** A new item: the first of each option, or a copy of the previous item's options with no photos or text. */
export function newItem(product: Product, like?: ItemChoice): ItemChoice {
  return {
    sizeId: like?.sizeId ?? product.sizes[0]?.id ?? "",
    colourId: like?.colourId ?? product.colours[0]?.id ?? "",
    frameTypeId: like?.frameTypeId ?? null,
    photos: Array<UploadedPhoto | null>(product.photoSlots).fill(null),
    text: {},
    instructions: "",
  };
}

/** The item list for a new quantity: extra items copy the last one's options; fewer drops from the end. */
export function resize(product: Product, items: readonly ItemChoice[], qty: number): ItemChoice[] {
  const next = items.slice(0, qty);
  while (next.length < qty) next.push(newItem(product, next[next.length - 1]));
  return next;
}

export type NewCartLine = Omit<CartLine, "key">;

/**
 * Cart lines for the items. Personalised items stay one line each (their own photos and text);
 * identical wall art items are one line with their count as its quantity.
 */
export function cartLinesOf(product: ProductDto, items: readonly ItemChoice[]): NewCartLine[] {
  const lines: NewCartLine[] = [];
  for (const item of items) {
    const resolved = resolveItem(product, item);
    if (!resolved) continue;
    const line = lineOf(product, item, resolved);
    const same = product.kind === "wall_art" ? lines.find((l) => sameOptions(l, line)) : undefined;
    if (same) same.qty += 1;
    else lines.push(line);
  }
  return lines;
}

const sameOptions = (a: NewCartLine, b: NewCartLine) => a.sizeId === b.sizeId && a.colourId === b.colourId && a.frameTypeId === b.frameTypeId;

function lineOf(product: ProductDto, item: ItemChoice, { size, colour, frameType }: ResolvedItem): NewCartLine {
  return {
    productId: product.id, sizeId: size.id, colourId: colour.id, frameTypeId: frameType?.id ?? null, frameTypeName: frameType?.name ?? null,
    sizePriceCents: size.priceCents, colourSurchargeCents: colour.surchargeCents, frameTypeCents: frameType?.priceCents ?? 0, discountPct: product.discountPct,
    slug: product.slug, name: product.name, image: product.images[0]?.url ?? "", kind: product.kind,
    sizeLabel: `${size.label} · ${sizeDims(size)}`, colourName: colour.name, colourHex: colour.hex,
    qty: 1, photoSlots: product.photoSlots, textFields: [...product.textFields], photos: [...item.photos],
    personalisation: { ...item.text }, instructions: item.instructions,
  };
}
