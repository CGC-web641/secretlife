import { z } from "zod";
import { CATEGORY_TYPES, TEXT_FIELDS } from "@/shared/catalog";

// Catalogue validation (prompt 04), shared by the admin forms and the server actions.
// Every object is strict: unknown keys are rejected.

export const LIMITS = {
  slug: { min: 3, max: 80 },
  name: { min: 3, max: 80 },
  /** Products need 80+ characters to be published; drafts may be shorter while being written. */
  description: { min: 80, max: 2000 },
  categoryDescription: { min: 2, max: 500 },
  /** SEO lengths are advice (warnings); the hard caps only stop abuse. */
  seoTitle: { advisedMax: 60, max: 120 },
  seoDescription: { advisedMin: 70, advisedMax: 160, max: 320 },
  alt: { min: 5, max: 125 },
  included: { items: 8, min: 2, max: 80 },
  priceCents: { min: 100, max: 10_000_000 },
  discountPct: { min: 1, max: 90 },
  photoSlots: { max: 12 },
  images: { max: 12 },
  stockQuantity: { max: 100_000 },
} as const;

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const uuid = z.uuid("Choose a valid item.");

export const SlugSchema = z
  .string()
  .min(LIMITS.slug.min, `Use at least ${LIMITS.slug.min} characters.`)
  .max(LIMITS.slug.max, `Use at most ${LIMITS.slug.max} characters.`)
  .regex(SLUG_PATTERN, "Use lowercase letters, numbers and single hyphens (e.g. birthday-frame).");

export const NameSchema = z
  .string()
  .trim()
  .min(LIMITS.name.min, `Use at least ${LIMITS.name.min} characters.`)
  .max(LIMITS.name.max, `Use at most ${LIMITS.name.max} characters.`);

/** The publishing rule for product descriptions (plain text, newlines allowed). */
export const DescriptionSchema = z
  .string()
  .trim()
  .min(LIMITS.description.min, `Write at least ${LIMITS.description.min} characters before publishing.`)
  .max(LIMITS.description.max, `Use at most ${LIMITS.description.max} characters.`);

/** What a draft may hold. Publishing re-checks with DescriptionSchema. */
export const DraftDescriptionSchema = z.string().trim().max(LIMITS.description.max, `Use at most ${LIMITS.description.max} characters.`);

export const SeoTitleSchema = z.string().trim().max(LIMITS.seoTitle.max, `Use at most ${LIMITS.seoTitle.max} characters.`).nullable().default(null);
export const SeoDescriptionSchema = z
  .string()
  .trim()
  .max(LIMITS.seoDescription.max, `Use at most ${LIMITS.seoDescription.max} characters.`)
  .nullable()
  .default(null);

export const AltSchema = z
  .string()
  .trim()
  .min(LIMITS.alt.min, `Describe the image in at least ${LIMITS.alt.min} characters.`)
  .max(LIMITS.alt.max, `Use at most ${LIMITS.alt.max} characters.`);

/** "What's included", one item per line in the form: blank lines are dropped before the checks. */
export const IncludedSchema = z
  .array(z.string().max(LIMITS.included.max * 2, "Keep each item under 80 characters.").transform((item) => item.trim()))
  .max(LIMITS.included.items * 4)
  .transform((items) => items.filter((item) => item !== ""))
  .pipe(
    z
      .array(z.string().min(LIMITS.included.min, "Each item needs at least 2 characters.").max(LIMITS.included.max, "Keep each item under 80 characters."))
      .max(LIMITS.included.items, `List at most ${LIMITS.included.items} items.`),
  );

export const PriceCentsSchema = z
  .number()
  .int("Prices are whole cents.")
  .min(LIMITS.priceCents.min, "The lowest price is Rs 1.00.")
  .max(LIMITS.priceCents.max, "The highest price is Rs 100,000.00.");

export const DiscountPctSchema = z
  .number()
  .int("Use a whole percentage.")
  .min(LIMITS.discountPct.min, `Use ${LIMITS.discountPct.min}% to ${LIMITS.discountPct.max}%.`)
  .max(LIMITS.discountPct.max, `Use ${LIMITS.discountPct.min}% to ${LIMITS.discountPct.max}%.`);

const uniqueIds = (max: number) =>
  z.array(uuid).max(max).refine((ids) => new Set(ids).size === ids.length, "Each item can be chosen once.");

/* ---------------------------------- Categories ---------------------------------- */

const CategoryFields = {
  name: NameSchema,
  slug: SlugSchema,
  type: z.enum(CATEGORY_TYPES),
  description: z.string().trim().min(LIMITS.categoryDescription.min, "Add a short description.").max(LIMITS.categoryDescription.max, "Use at most 500 characters."),
  intro: z.string().trim().max(2000).nullable().default(null),
  outro: z.string().trim().max(2000).nullable().default(null),
  seoTitle: SeoTitleSchema,
  seoDescription: SeoDescriptionSchema,
  /** A verified catalogue image to use as the cover; null keeps the current one. */
  imageUploadId: uuid.nullable().default(null),
  visible: z.boolean().default(true),
  featured: z.boolean().default(false),
};

export const CreateCategoryInput = z.strictObject(CategoryFields);
export type CreateCategoryInput = z.input<typeof CreateCategoryInput>;
export const UpdateCategoryInput = z.strictObject({ id: uuid, ...CategoryFields });
export type UpdateCategoryInput = z.input<typeof UpdateCategoryInput>;
export const ReorderInput = z.strictObject({ ids: uniqueIds(500).min(1) });
export const SetVisibilityInput = z.strictObject({ id: uuid, visible: z.boolean() });
export const SetFeaturedInput = z.strictObject({ id: uuid, featured: z.boolean() });
export const IdInput = z.strictObject({ id: uuid });

/* ----------------------------------- Products ----------------------------------- */

const ProductDetailsShape = z.strictObject({
  name: NameSchema,
  slug: SlugSchema,
  kind: z.enum(["personalised", "wall_art"]),
  description: DraftDescriptionSchema,
  included: IncludedSchema.default([]),
  photoSlots: z.number().int().min(0).max(LIMITS.photoSlots.max),
  textFields: z.array(z.enum(TEXT_FIELDS)).max(TEXT_FIELDS.length).refine((f) => new Set(f).size === f.length, "Each field can be chosen once.").default([]),
  isNew: z.boolean().default(false),
  discountPct: DiscountPctSchema.nullable().default(null),
  discountEndsAt: z.iso.datetime({ offset: true, message: "Choose a valid end date." }).nullable().default(null),
  /** Wall art only. The owner's count and the owner's label are independent (ADR 0032). */
  stockQuantity: z.number().int("Use a whole number.").min(0, "The quantity can't be negative.").max(LIMITS.stockQuantity.max, "Use at most 100,000.").nullable().default(null),
  soldOut: z.boolean().default(false),
  seoTitle: SeoTitleSchema,
  seoDescription: SeoDescriptionSchema,
});

type DetailsDraft = z.output<typeof ProductDetailsShape>;

function checkKind(d: DetailsDraft, ctx: z.RefinementCtx): void {
  const issue = (field: keyof DetailsDraft, message: string): void => ctx.addIssue({ code: "custom", path: [field], message });
  if (d.kind === "wall_art") {
    if (d.photoSlots !== 0) issue("photoSlots", "Wall art takes no customer photos.");
    if (d.textFields.length > 0) issue("textFields", "Wall art has no personalisation text.");
    return;
  }
  if (d.photoSlots < 1) issue("photoSlots", "Personalised frames need 1 to 12 photos.");
  if (d.stockQuantity !== null || d.soldOut) issue("stockQuantity", "Only wall art has stock: personalised frames are made to order.");
}

/** Cross-field rules that the database also enforces (photo slots and stock by kind, discount end needs a discount). */
function checkDetails(d: DetailsDraft, ctx: z.RefinementCtx): void {
  checkKind(d, ctx);
  if (d.discountEndsAt !== null && d.discountPct === null) ctx.addIssue({ code: "custom", path: ["discountEndsAt"], message: "Set a discount before its end date." });
}

export const ProductDetailsInput = ProductDetailsShape.superRefine(checkDetails);
export type ProductDetailsInput = z.input<typeof ProductDetailsInput>;
export type ProductDetails = z.output<typeof ProductDetailsInput>;

export const UpdateProductInput = z.strictObject({ id: uuid, details: ProductDetailsInput });
export const SetStatusInput = z.strictObject({ id: uuid, status: z.enum(["active", "draft", "archived"]) });

export const ImageInput = z.strictObject({ uploadId: uuid, alt: AltSchema });
export const ImagesSchema = z
  .array(ImageInput)
  .max(LIMITS.images.max, `Use at most ${LIMITS.images.max} images.`)
  .refine((images) => new Set(images.map((i) => i.uploadId)).size === images.length, "Each image can be used once.");
export const SizePriceInput = z.strictObject({ sizeId: uuid, priceCents: PriceCentsSchema });
export const SizesSchema = z
  .array(SizePriceInput)
  .max(30)
  .refine((sizes) => new Set(sizes.map((s) => s.sizeId)).size === sizes.length, "Each size can be offered once.");

export const SetImagesInput = z.strictObject({ productId: uuid, images: ImagesSchema });
export const SetSizesInput = z.strictObject({ productId: uuid, sizes: SizesSchema });
export const SetColoursInput = z.strictObject({ productId: uuid, colourIds: uniqueIds(30) });
export const SetFrameTypesInput = z.strictObject({ productId: uuid, frameTypeIds: uniqueIds(30) });
export const SetCategoriesInput = z.strictObject({ productId: uuid, categoryIds: uniqueIds(30) });

/** The admin form's single save: details, links and the wanted status in one transaction. */
export const SaveProductInput = z.strictObject({
  id: uuid.nullable().default(null),
  details: ProductDetailsInput,
  categoryIds: uniqueIds(30).default([]),
  sizes: SizesSchema.default([]),
  colourIds: uniqueIds(30).default([]),
  frameTypeIds: uniqueIds(30).default([]),
  images: ImagesSchema.default([]),
  status: z.enum(["active", "draft"]).default("draft"),
  /** The quantity the form was opened with. If it wasn't edited, orders placed meanwhile keep their effect. */
  stockQuantityWas: z.number().int().min(0).nullish(),
});
export type SaveProductInput = z.input<typeof SaveProductInput>;
export type SaveProductData = z.output<typeof SaveProductInput>;

/* ------------------------------ Options (settings) ------------------------------ */

const inches = z.number().positive("Use a size above 0.").max(100, "Use at most 100 inches.").multipleOf(0.01, "Use at most two decimals.");

export const SaveFrameSizeInput = z.strictObject({
  id: uuid.nullable().default(null),
  label: z.string().trim().min(1, "Name the size.").max(40, "Use at most 40 characters."),
  widthIn: inches,
  heightIn: inches,
  basePriceCents: PriceCentsSchema,
  active: z.boolean().default(true),
});
export type SaveFrameSizeInput = z.input<typeof SaveFrameSizeInput>;

export const SaveFrameColourInput = z.strictObject({
  id: uuid.nullable().default(null),
  name: z.string().trim().min(2, "Name the colour.").max(40, "Use at most 40 characters."),
  hex: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a colour like #1d1d1d."),
  surchargeCents: z.number().int("Use whole cents.").min(0, "The extra charge can't be negative.").max(LIMITS.priceCents.max, "The highest price is Rs 100,000.00."),
  active: z.boolean().default(true),
});
export type SaveFrameColourInput = z.input<typeof SaveFrameColourInput>;

export const SaveAddOnInput = z.strictObject({
  id: uuid.nullable().default(null),
  code: z.string().regex(/^[a-z0-9_]{2,40}$/, "Use 2–40 lowercase letters, numbers or underscores."),
  name: z.string().trim().min(2, "Name the extra.").max(60, "Use at most 60 characters."),
  description: z.string().trim().max(200, "Use at most 200 characters.").default(""),
  priceCents: PriceCentsSchema,
  active: z.boolean().default(true),
});
export type SaveAddOnInput = z.input<typeof SaveAddOnInput>;

const FrameTypePriceInput = z.strictObject({
  sizeId: uuid,
  priceCents: z.number().int("Use whole cents.").min(0, "The price can't be negative.").max(LIMITS.priceCents.max, "The highest price is Rs 100,000.00."),
});

/** A frame type and its price at each size it comes in (sizes left out don't offer it). */
export const SaveFrameTypeInput = z.strictObject({
  id: uuid.nullable().default(null),
  name: z.string().trim().min(2, "Name the frame type.").max(40, "Use at most 40 characters."),
  description: z.string().trim().max(160, "Use at most 160 characters.").default(""),
  prices: z
    .array(FrameTypePriceInput)
    .max(30)
    .refine((prices) => new Set(prices.map((p) => p.sizeId)).size === prices.length, "Each size can have one price."),
  active: z.boolean().default(true),
});
export type SaveFrameTypeInput = z.input<typeof SaveFrameTypeInput>;

export const OPTION_KINDS = ["size", "colour", "frame_type", "add_on"] as const;
export type OptionKind = (typeof OPTION_KINDS)[number];
export const DeleteOptionInput = z.strictObject({ kind: z.enum(OPTION_KINDS), id: uuid });

/* --------------------------------- SEO warnings --------------------------------- */

export interface SeoWarnings {
  readonly seoTitle?: string;
  readonly seoDescription?: string;
}

/** Length advice for search listings. Shown next to the counters; never blocks saving. */
export function seoWarnings(input: { readonly seoTitle: string | null; readonly seoDescription: string | null }): SeoWarnings {
  const title = input.seoTitle?.trim() ?? "";
  const description = input.seoDescription?.trim() ?? "";
  const { advisedMax: titleMax } = LIMITS.seoTitle;
  const { advisedMin, advisedMax } = LIMITS.seoDescription;
  return {
    ...(title.length > titleMax ? { seoTitle: `Search engines usually cut titles after ${titleMax} characters.` } : {}),
    ...(description.length > 0 && description.length < advisedMin ? { seoDescription: `Aim for ${advisedMin}–${advisedMax} characters.` } : {}),
    ...(description.length > advisedMax ? { seoDescription: `Search engines usually cut descriptions after ${advisedMax} characters.` } : {}),
  };
}
