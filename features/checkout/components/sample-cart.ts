import type { CartLine } from "@/features/cart";

/**
 * A demo cart for previewing checkout in development (never shown in production). Its ids are
 * placeholders, so the server can't price or order it.
 */
export const SAMPLE_CART: CartLine[] = [
  { key: "demo-1", slug: "four-photo-collage-frame", name: "Four-Photo Collage Frame", image: "/placeholders/f-collage-oak.svg", kind: "personalised", sizeLabel: "Large · 16 × 20 in", colourName: "Natural Oak", colourHex: "#c49a6c",
    productId: "demo-product-1", sizeId: "demo-size-large", colourId: "demo-colour-oak", sizePriceCents: 704_700, colourSurchargeCents: 0, frameTypeId: null, frameTypeName: null, frameTypeCents: 0, discountPct: null, qty: 1, photoSlots: 4, textFields: ["title"], photos: [null, null, null, null], personalisation: { title: "Amma's 60th" } },
  { key: "demo-2", slug: "anniversary-names-frame", name: "Anniversary Names & Date Print", image: "/placeholders/f-names-black.svg", kind: "personalised", sizeLabel: "A4 · 8.3 × 11.7 in", colourName: "Matte Black", colourHex: "#1d1d1d",
    productId: "demo-product-2", sizeId: "demo-size-a4", colourId: "demo-colour-black", sizePriceCents: 279_200, colourSurchargeCents: 0, frameTypeId: null, frameTypeName: null, frameTypeCents: 0, discountPct: null, qty: 1, photoSlots: 1, textFields: ["names", "date", "message"], photos: [null], personalisation: {} },
  { key: "demo-3", slug: "sage-botanical-print", name: "Sage Botanical Wall Art", image: "/placeholders/a-botanical-oak.svg", kind: "wall_art", sizeLabel: "A4 · 8.3 × 11.7 in", colourName: "Natural Oak", colourHex: "#c49a6c",
    productId: "demo-product-3", sizeId: "demo-size-a4", colourId: "demo-colour-oak", sizePriceCents: 379_000, colourSurchargeCents: 0, frameTypeId: null, frameTypeName: null, frameTypeCents: 0, discountPct: null, qty: 1, photoSlots: 0, textFields: [], photos: [], personalisation: {} },
];
