import type { CategoryDto, ProductDto } from "@/shared/catalog";

export const ORIGIN = "https://www.secretlife.lk";
export const DELIVERY = { feeCents: 40_000, freeThresholdCents: 1_200_000 } as const;

/** A published personalised product: two sizes (Rs 3,490 and Rs 5,490), colours +Rs 0 / +Rs 500. */
export function productDto(overrides: Partial<ProductDto> = {}): ProductDto {
  return {
    id: "8f0c2d4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f",
    slug: "birthday-memory-frame",
    name: "Birthday Memory Frame",
    kind: "personalised",
    description: "Send us your favourite birthday photo and our designers retouch it, print it on premium matte paper and frame it by hand.",
    included: ["Design and two revisions"],
    photoSlots: 1,
    textFields: ["names"],
    isNew: false,
    discountPct: null,
    discountEndsAt: null,
    images: [{ url: "https://assets.secretlife.lk/catalog/birthday.webp", alt: "Frame" }, { url: "/placeholders/frame-2.svg", alt: "Detail" }],
    categories: [{ id: "c1", slug: "birthday", name: "Birthday" }],
    sizes: [
      { id: "11111111-aaaa-4aaa-8aaa-111111111111", label: "Small", widthIn: 6, heightIn: 8, priceCents: 349_000 },
      { id: "22222222-bbbb-4bbb-8bbb-222222222222", label: "Medium", widthIn: 12, heightIn: 16, priceCents: 549_000 },
    ],
    colours: [{ id: "k1", name: "Black", hex: "#111111", surchargeCents: 0 }, { id: "k2", name: "Oak", hex: "#a0522d", surchargeCents: 50_000 }],
    frameTypes: [],
    available: true,
    stock: null,
    priceRange: { lowCents: 349_000, highCents: 599_000 },
    seoTitle: null,
    seoDescription: null,
    updatedAt: "2026-12-01T10:00:00.000Z",
    ...overrides,
  };
}

export function categoryDto(overrides: Partial<CategoryDto> = {}): CategoryDto {
  return {
    id: "c1", slug: "birthday", name: "Birthday", type: "occasion", description: "Frames for birthdays.",
    intro: null, outro: null, seoTitle: null, seoDescription: null, imageUrl: null, featured: true, ...overrides,
  };
}
