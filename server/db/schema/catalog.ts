import "server-only";
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, id, isSlug, lengthBetween, timestamptz, updatedAt } from "./columns";
import { uploads } from "./media";

export const categoryTypeEnum = pgEnum("category_type", ["occasion", "collection"]);
export const productKindEnum = pgEnum("product_kind", ["personalised", "wall_art"]);
export const productStatusEnum = pgEnum("product_status", ["active", "draft", "archived"]);
export const textFieldEnum = pgEnum("text_field", ["names", "date", "message", "title"]);
export const slugEntityEnum = pgEnum("slug_entity", ["product", "category"]);

const sort = () => integer("sort").notNull().default(0);

export const categories = pgTable(
  "categories",
  {
    id: id(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    type: categoryTypeEnum("type").notNull(),
    description: text("description").notNull(),
    intro: text("intro"),
    outro: text("outro"),
    seoTitle: text("seo_title"),
    seoDescription: text("seo_description"),
    imageKey: text("image_key"),
    visible: boolean("visible").notNull().default(true),
    featured: boolean("featured").notNull().default(false),
    sort: sort(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("categories_slug_uq").on(t.slug),
    check("categories_slug_format", isSlug(t.slug)),
    check("categories_name_length", lengthBetween(t.name, 2, 80)),
  ],
);

export const products = pgTable(
  "products",
  {
    id: id(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    kind: productKindEnum("kind").notNull(),
    description: text("description").notNull(),
    included: jsonb("included").$type<string[]>().notNull().default([]),
    photoSlots: integer("photo_slots").notNull(),
    textFields: textFieldEnum("text_fields").array().notNull().default(sql`'{}'`),
    discountPct: integer("discount_pct"),
    discountEndsAt: timestamptz("discount_ends_at"),
    isNew: boolean("is_new").notNull().default(false),
    /** Pieces the owner says are ready to sell (wall art only); null = not counted. Orders reduce it (ADR 0033). */
    stockQuantity: integer("stock_quantity"),
    /** Set by the owner, whatever the quantity says (ADR 0032). Blocks checkout. */
    soldOut: boolean("sold_out").notNull().default(false),
    status: productStatusEnum("status").notNull().default("draft"),
    seoTitle: text("seo_title"),
    seoDescription: text("seo_description"),
    sort: sort(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("products_slug_uq").on(t.slug),
    index("products_status_sort_idx").on(t.status, t.sort),
    check("products_slug_format", isSlug(t.slug)),
    check("products_name_length", lengthBetween(t.name, 2, 120)),
    check(
      "products_photo_slots_by_kind",
      sql`(${t.kind} = 'wall_art' and ${t.photoSlots} = 0) or (${t.kind} = 'personalised' and ${t.photoSlots} between 1 and 12)`,
    ),
    check("products_discount_range", sql`${t.discountPct} is null or ${t.discountPct} between 1 and 90`),
    check("products_discount_end_needs_discount", sql`${t.discountEndsAt} is null or ${t.discountPct} is not null`),
    check("products_stock_quantity_non_negative", sql`${t.stockQuantity} is null or ${t.stockQuantity} >= 0`),
    check("products_stock_wall_art_only", sql`${t.kind} = 'wall_art' or (${t.stockQuantity} is null and not ${t.soldOut})`),
    check("products_included_is_array", sql`jsonb_typeof(${t.included}) = 'array'`),
  ],
);

export const productCategories = pgTable(
  "product_categories",
  {
    productId: uuid("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
    categoryId: uuid("category_id").notNull().references(() => categories.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.productId, t.categoryId] }), index("product_categories_category_idx").on(t.categoryId)],
);

export const productImages = pgTable(
  "product_images",
  {
    id: id(),
    productId: uuid("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
    uploadId: uuid("upload_id").notNull().references(() => uploads.id, { onDelete: "restrict" }),
    /** Meaningful alt text is required (WCAG 2.2 AA). */
    alt: text("alt").notNull(),
    sort: sort(),
  },
  (t) => [
    index("product_images_product_idx").on(t.productId, t.sort),
    check("product_images_alt_length", lengthBetween(t.alt, 1, 200)),
  ],
);

export const frameSizes = pgTable(
  "frame_sizes",
  {
    id: id(),
    label: text("label").notNull(),
    widthIn: numeric("width_in", { precision: 5, scale: 2 }).notNull(),
    heightIn: numeric("height_in", { precision: 5, scale: 2 }).notNull(),
    basePriceCents: integer("base_price_cents").notNull(),
    active: boolean("active").notNull().default(true),
    sort: sort(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("frame_sizes_label_uq").on(t.label),
    check("frame_sizes_dimensions_positive", sql`${t.widthIn} > 0 and ${t.heightIn} > 0`),
    check("frame_sizes_base_price_positive", sql`${t.basePriceCents} > 0`),
  ],
);

export const frameColours = pgTable(
  "frame_colours",
  {
    id: id(),
    name: text("name").notNull(),
    hex: text("hex").notNull(),
    surchargeCents: integer("surcharge_cents").notNull().default(0),
    active: boolean("active").notNull().default(true),
    sort: sort(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("frame_colours_name_uq").on(t.name),
    check("frame_colours_hex_format", sql`${t.hex} ~ '^#[0-9a-fA-F]{6}$'`),
    check("frame_colours_surcharge_non_negative", sql`${t.surchargeCents} >= 0`),
  ],
);

/**
 * Frame types (mats, glass, wood…): the owner sets a price for each size it comes in; a size with
 * no price row doesn't offer that type. The price adds to the size price like a colour surcharge.
 */
export const frameTypes = pgTable(
  "frame_types",
  {
    id: id(),
    name: text("name").notNull(),
    /** One line for the customer, e.g. "Solid teak with a glass front". May be empty. */
    description: text("description").notNull(),
    active: boolean("active").notNull().default(true),
    sort: sort(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("frame_types_name_uq").on(t.name),
    check("frame_types_name_length", lengthBetween(t.name, 2, 40)),
    check("frame_types_description_length", sql`char_length(${t.description}) <= 160`),
  ],
);

export const frameTypePrices = pgTable(
  "frame_type_prices",
  {
    frameTypeId: uuid("frame_type_id").notNull().references(() => frameTypes.id, { onDelete: "cascade" }),
    sizeId: uuid("size_id").notNull().references(() => frameSizes.id, { onDelete: "cascade" }),
    priceCents: integer("price_cents").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.frameTypeId, t.sizeId] }),
    index("frame_type_prices_size_idx").on(t.sizeId),
    check("frame_type_prices_price_non_negative", sql`${t.priceCents} >= 0`),
  ],
);

export const productSizes = pgTable(
  "product_sizes",
  {
    productId: uuid("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
    sizeId: uuid("size_id").notNull().references(() => frameSizes.id, { onDelete: "restrict" }),
    priceCents: integer("price_cents").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.productId, t.sizeId] }),
    check("product_sizes_price_positive", sql`${t.priceCents} > 0`),
  ],
);

export const productColours = pgTable(
  "product_colours",
  {
    productId: uuid("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
    colourId: uuid("colour_id").notNull().references(() => frameColours.id, { onDelete: "restrict" }),
  },
  (t) => [primaryKey({ columns: [t.productId, t.colourId] })],
);

/** The frame types a product offers (the owner ticks them, like colours). */
export const productFrameTypes = pgTable(
  "product_frame_types",
  {
    productId: uuid("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
    frameTypeId: uuid("frame_type_id").notNull().references(() => frameTypes.id, { onDelete: "restrict" }),
  },
  (t) => [primaryKey({ columns: [t.productId, t.frameTypeId] }), index("product_frame_types_frame_type_idx").on(t.frameTypeId)],
);

export const addOns = pgTable(
  "add_ons",
  {
    id: id(),
    code: text("code").notNull(),
    name: text("name").notNull(),
    description: text("description").notNull(),
    priceCents: integer("price_cents").notNull(),
    active: boolean("active").notNull().default(true),
    sort: sort(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("add_ons_code_uq").on(t.code),
    check("add_ons_code_format", sql`${t.code} ~ '^[a-z0-9_]+$'`),
    check("add_ons_price_non_negative", sql`${t.priceCents} >= 0`),
  ],
);

export const slugRedirects = pgTable(
  "slug_redirects",
  {
    id: id(),
    entity: slugEntityEnum("entity").notNull(),
    oldSlug: text("old_slug").notNull(),
    newSlug: text("new_slug").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("slug_redirects_entity_old_slug_uq").on(t.entity, t.oldSlug),
    check("slug_redirects_old_slug_format", isSlug(t.oldSlug)),
    check("slug_redirects_new_slug_format", isSlug(t.newSlug)),
    check("slug_redirects_changes_slug", sql`${t.oldSlug} <> ${t.newSlug}`),
  ],
);
