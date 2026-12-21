import { describe, expect, it } from "vitest";
import type { z } from "zod";
import {
  AltSchema,
  CreateCategoryInput,
  DeleteOptionInput,
  DescriptionSchema,
  DiscountPctSchema,
  DraftDescriptionSchema,
  IncludedSchema,
  NameSchema,
  PriceCentsSchema,
  ProductDetailsInput,
  SaveAddOnInput,
  SaveFrameColourInput,
  SaveFrameSizeInput,
  SaveProductInput,
  SeoDescriptionSchema,
  SeoTitleSchema,
  seoWarnings,
  SetImagesInput,
  SlugSchema,
} from "@/shared/schemas/catalog";

const ok = (schema: z.ZodType, value: unknown) => schema.safeParse(value).success;
const text = (n: number, ch = "a") => ch.repeat(n);

describe("length rules: min-1, min, max, max+1", () => {
  it.each([
    ["slug", SlugSchema, 3, 80],
    ["name", NameSchema, 3, 80],
    ["description (to publish)", DescriptionSchema, 80, 2000],
    ["alt text", AltSchema, 5, 125],
  ] as const)("%s", (_name, schema, min, max) => {
    expect(ok(schema, text(min - 1))).toBe(false);
    expect(ok(schema, text(min))).toBe(true);
    expect(ok(schema, text(max))).toBe(true);
    expect(ok(schema, text(max + 1))).toBe(false);
  });

  it("lets a draft description be short but not longer than 2000", () => {
    expect(ok(DraftDescriptionSchema, "")).toBe(true);
    expect(ok(DraftDescriptionSchema, text(2000))).toBe(true);
    expect(ok(DraftDescriptionSchema, text(2001))).toBe(false);
  });

  it("caps SEO fields hard at 120 / 320 (shorter limits are warnings)", () => {
    expect(ok(SeoTitleSchema, text(120))).toBe(true);
    expect(ok(SeoTitleSchema, text(121))).toBe(false);
    expect(ok(SeoDescriptionSchema, text(320))).toBe(true);
    expect(ok(SeoDescriptionSchema, text(321))).toBe(false);
    expect(ok(SeoTitleSchema, null)).toBe(true);
  });
});

describe("slug format", () => {
  it.each(["classic-frame", "a4-print", "abc"])("accepts %s", (slug) => expect(ok(SlugSchema, slug)).toBe(true));
  it.each(["Classic", "two--hyphens", "-leading", "trailing-", "spa ce", "under_score", "ünïcode"])("rejects %s", (slug) => expect(ok(SlugSchema, slug)).toBe(false));
});

describe("SEO warnings", () => {
  it("warns above 60 title characters, and outside 70–160 description characters", () => {
    expect(seoWarnings({ seoTitle: text(60), seoDescription: text(70) })).toEqual({});
    expect(seoWarnings({ seoTitle: text(61), seoDescription: text(160) })).toHaveProperty("seoTitle");
    expect(seoWarnings({ seoTitle: null, seoDescription: text(69) })).toHaveProperty("seoDescription");
    expect(seoWarnings({ seoTitle: null, seoDescription: text(161) })).toHaveProperty("seoDescription");
    expect(seoWarnings({ seoTitle: null, seoDescription: null })).toEqual({});
  });
});

describe("included", () => {
  it("allows up to 8 items of 2–80 characters and drops blank lines", () => {
    expect(IncludedSchema.parse(["Free proof", "  ", ""])).toEqual(["Free proof"]);
    expect(ok(IncludedSchema, Array.from({ length: 8 }, () => "ok"))).toBe(true);
    expect(ok(IncludedSchema, Array.from({ length: 9 }, () => "ok"))).toBe(false);
    expect(ok(IncludedSchema, ["a"])).toBe(false);
    expect(ok(IncludedSchema, [text(2)])).toBe(true);
    expect(ok(IncludedSchema, [text(80)])).toBe(true);
    expect(ok(IncludedSchema, [text(81)])).toBe(false);
  });
});

describe("numbers", () => {
  it("prices are integer cents from 100 to 10,000,000", () => {
    expect([99, 100, 10_000_000, 10_000_001, 150.5].map((v) => ok(PriceCentsSchema, v))).toEqual([false, true, true, false, false]);
  });

  it("discounts are whole percentages from 1 to 90", () => {
    expect([0, 1, 90, 91, 12.5].map((v) => ok(DiscountPctSchema, v))).toEqual([false, true, true, false, false]);
  });

  it("frame sizes take positive inches with at most two decimals", () => {
    const size = (widthIn: number) => ok(SaveFrameSizeInput, { label: "A4", widthIn, heightIn: 11.69, basePriceCents: 349_000 });
    expect([0, 0.01, 8.27, 100, 100.01, 8.271].map(size)).toEqual([false, true, true, true, false, false]);
  });

  it("colour surcharges may be zero but not negative; hex must be #rrggbb", () => {
    const colour = (hex: string, surchargeCents: number) => ok(SaveFrameColourInput, { name: "Oak", hex, surchargeCents });
    expect([colour("#c49a6c", 0), colour("#C49A6C", 300), colour("#c49a6", 0), colour("c49a6c", 0), colour("#c49a6c", -1)]).toEqual([true, true, false, false, false]);
  });

  it("add-on codes are lowercase with underscores", () => {
    const addOn = (code: string) => ok(SaveAddOnInput, { code, name: "Gift wrap", priceCents: 45_000 });
    expect(["giftwrap", "gift_wrap", "g", "Gift", "gift-wrap"].map(addOn)).toEqual([true, true, false, false, false]);
  });
});

describe("product details cross-field rules", () => {
  const base = { name: "Frame", slug: "frame", kind: "personalised", description: "", photoSlots: 1 } as const;

  it("personalised frames need 1–12 photo slots; wall art none and no text fields", () => {
    expect([0, 1, 12, 13].map((photoSlots) => ok(ProductDetailsInput, { ...base, photoSlots }))).toEqual([false, true, true, false]);
    expect(ok(ProductDetailsInput, { ...base, kind: "wall_art", photoSlots: 0 })).toBe(true);
    expect(ok(ProductDetailsInput, { ...base, kind: "wall_art", photoSlots: 1 })).toBe(false);
    expect(ok(ProductDetailsInput, { ...base, kind: "wall_art", photoSlots: 0, textFields: ["names"] })).toBe(false);
  });

  it("a discount end date needs a discount; text fields can't repeat", () => {
    expect(ok(ProductDetailsInput, { ...base, discountEndsAt: "2027-01-01T00:00:00Z" })).toBe(false);
    expect(ok(ProductDetailsInput, { ...base, discountPct: 10, discountEndsAt: "2027-01-01T00:00:00+05:30" })).toBe(true);
    expect(ok(ProductDetailsInput, { ...base, textFields: ["names", "names"] })).toBe(false);
  });

  it("images and sizes can't repeat", () => {
    const id = "0b8c6a2e-1f3d-4c5b-9a7e-2d4f6b8a0c1e";
    expect(ok(SetImagesInput, { productId: id, images: [{ uploadId: id, alt: "A frame" }, { uploadId: id, alt: "A frame" }] })).toBe(false);
    expect(ok(SaveProductInput, { details: base, sizes: [{ sizeId: id, priceCents: 100 }, { sizeId: id, priceCents: 200 }] })).toBe(false);
  });
});

describe("unknown keys", () => {
  it.each([
    ["product save", SaveProductInput, { details: { name: "Frame", slug: "frame", kind: "personalised", description: "", photoSlots: 1 }, price: 1 }],
    ["product details", ProductDetailsInput, { name: "Frame", slug: "frame", kind: "personalised", description: "", photoSlots: 1, status: "active" }],
    ["category", CreateCategoryInput, { name: "Birthday", slug: "birthday", type: "occasion", description: "Frames.", sort: 1 }],
    ["size", SaveFrameSizeInput, { label: "A4", widthIn: 8, heightIn: 11, basePriceCents: 349_000, sort: 2 }],
    ["delete", DeleteOptionInput, { kind: "size", id: "0b8c6a2e-1f3d-4c5b-9a7e-2d4f6b8a0c1e", force: true }],
  ] as const)("rejects extra keys on %s", (_name, schema, value) => {
    expect(ok(schema, value)).toBe(false);
  });
});

describe("stock", () => {
  const details = (kind: "personalised" | "wall_art", stock: object) => ({ name: "Print", slug: "print", kind, description: "", photoSlots: kind === "wall_art" ? 0 : 1, ...stock });

  it("accepts any count with either label on wall art", () => {
    for (const stock of [{}, { stockQuantity: 0, soldOut: false }, { stockQuantity: 8, soldOut: true }, { stockQuantity: null, soldOut: true }]) {
      expect(ok(ProductDetailsInput, details("wall_art", stock))).toBe(true);
    }
  });

  it.each([-1, 1.5, 100_001])("rejects a quantity of %s", (stockQuantity) => {
    expect(ok(ProductDetailsInput, details("wall_art", { stockQuantity }))).toBe(false);
  });

  it("belongs to wall art only", () => {
    expect(ok(ProductDetailsInput, details("personalised", { stockQuantity: 3 }))).toBe(false);
    expect(ok(ProductDetailsInput, details("personalised", { soldOut: true }))).toBe(false);
  });
});
