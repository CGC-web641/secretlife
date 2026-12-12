import type { CheckoutOptions } from "@/features/checkout";
import type { ProductDto } from "@/shared/catalog";
import { addOns, frameColours, frameSizes, products } from "@/shared/mock-data/catalog";

const cents = (rupees: number): number => Math.round(rupees * 100);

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
    sizes, colours, available: sizes.length > 0 && colours.length > 0,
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
