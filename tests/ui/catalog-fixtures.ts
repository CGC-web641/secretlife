import { vi } from "vitest";
import type { CartLine } from "@/features/cart";
import type { CheckoutOptions, GetQuote } from "@/features/checkout";
import { previewOrder, previewUnitPrice } from "@/shared/pricing-display";
import type { QuoteDto, QuoteInput } from "@/shared/schemas/pricing";
import type { ProductDto } from "@/shared/catalog";
import { addOns, frameColours, frameSizes, products } from "@/server/db/seed/data/catalog";

const cents = (rupees: number): number => Math.round(rupees * 100);

function priceRange(sizes: number[], surcharges: number[], discountPct: number | null): ProductDto["priceRange"] {
  if (sizes.length === 0 || surcharges.length === 0) return null;
  return {
    lowCents: previewUnitPrice(Math.min(...sizes), Math.min(...surcharges), 0, discountPct).price,
    highCents: previewUnitPrice(Math.max(...sizes), Math.max(...surcharges), 0, discountPct).price,
  };
}

/** A `getQuote` that never answers: the page keeps showing the display mirror. */
export const pendingQuote = (): GetQuote => vi.fn(() => new Promise<never>(() => undefined));

/**
 * A `getQuote` stand-in: prices the request the way the server would for the fixture catalogue.
 * `adjust` lets a test make the server disagree with the display mirror (the server must win).
 */
export function fakeGetQuote(lines: readonly CartLine[], adjust: (q: QuoteDto) => QuoteDto = (q) => q): GetQuote {
  return vi.fn(async (input: QuoteInput) => {
    const options = checkoutOptions();
    const addOns = options.addOns.filter((a) => (input.addOnCodes ?? []).includes(a.code)).map(({ id, code, name, priceCents }) => ({ id, code, name, priceCents }));
    const lineDetails = input.items.map((item) => {
      const l = lines.find((x) => x.productId === item.productId && x.sizeId === item.sizeId && x.colourId === item.colourId && x.frameTypeId === (item.frameTypeId ?? null));
      if (!l) throw new Error("fakeGetQuote: unknown line");
      return { ...item, kind: l.kind, sizePriceCents: l.sizePriceCents, colourSurchargeCents: l.colourSurchargeCents, frameTypeId: l.frameTypeId, frameTypeCents: l.frameTypeCents, discountPct: l.discountPct };
    });
    const breakdown = previewOrder({ lines: lineDetails, addOns, delivery: options.delivery });
    return { ok: true as const, data: adjust({ ...breakdown, lineDetails, addOns }) };
  });
}

/** A storefront `ProductDto` built from the prototype catalogue, as the server would return it after seeding. */
export function productDto(slug: string): ProductDto {
  const p = products.find((x) => x.slug === slug);
  if (!p) throw new Error(`fixture product ${slug} missing`);
  const sizes = p.sizePrices.flatMap((sp) => {
    const s = frameSizes.find((x) => x.id === sp.sizeId && x.active);
    return s ? [{ id: s.id, label: s.label, widthIn: s.widthIn, heightIn: s.heightIn, priceCents: cents(sp.price) }] : [];
  });
  const colours = frameColours
    .filter((c) => c.active && p.colourIds.includes(c.id))
    .map((c) => ({ id: c.id, name: c.name, hex: c.hex, surchargeCents: cents(c.surcharge) }));
  return {
    id: p.id, slug: p.slug, name: p.name, kind: p.kind === "wall-art" ? "wall_art" : "personalised",
    description: p.description, included: p.included, photoSlots: p.photoSlots, textFields: p.textFields,
    isNew: p.isNew, discountPct: p.discountPct ?? null, discountEndsAt: null,
    images: p.images.map((url) => ({ url, alt: p.name })), categories: [],
    sizes, colours, frameTypes: [], available: sizes.length > 0 && colours.length > 0,
    stock: p.kind === "wall-art" ? { soldOut: p.soldOut ?? false, quantity: p.soldOut ? null : (p.stockQuantity ?? null) } : null,
    priceRange: priceRange(sizes.map((x) => x.priceCents), colours.map((x) => x.surchargeCents), p.discountPct ?? null),
    seoTitle: null, seoDescription: null, updatedAt: p.createdAt,
  };
}

/** Checkout options as the store options service returns them for the seeded catalogue. */
export function checkoutOptions(): CheckoutOptions {
  return {
    addOns: addOns.filter((a) => a.active).map((a) => ({ id: `addon-${a.id}`, code: a.id, name: a.name, description: a.description, priceCents: cents(a.price) })),
    delivery: { feeCents: 40_000, freeThresholdCents: 1_200_000 },
  };
}
