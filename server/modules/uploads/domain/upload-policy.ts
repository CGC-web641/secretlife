import "server-only";
import { z } from "zod";
import { CART_DAYS } from "@/shared/retention";
import { UPLOAD_PURPOSES, UPLOAD_TYPES, type UploadPurpose } from "@/shared/schemas/uploads";

const MB = 1024 * 1024;

export interface PurposeLimits {
  /** Declared content types the browser may send (not configurable: a security decision). */
  readonly types: readonly string[];
  readonly maxBytes: number;
  /** Live (pending or verified) uploads per owner: per cart or order, or per staff member for catalogue images. */
  readonly perOwner: number;
  readonly urlTtlSeconds: number;
}

export type UploadLimits = Readonly<Record<UploadPurpose, PurposeLimits>>;

/**
 * Catalogue images one staff account may add across all products. Only a safety ceiling: the 12
 * images per product are checked when the product is saved (`LIMITS.images`).
 */
const LIBRARY_IMAGES = 1000;

/**
 * Defaults from prompt 06. Photos are 12 per order item and 40 per order: the per-item cap is the
 * product's photo slots (checked by checkout), the per-owner cap here is the 40.
 */
export const DEFAULT_UPLOAD_LIMITS: UploadLimits = {
  photo: { types: UPLOAD_TYPES.photo, maxBytes: 20 * MB, perOwner: 40, urlTtlSeconds: 300 },
  slip: { types: UPLOAD_TYPES.slip, maxBytes: 5 * MB, perOwner: 3, urlTtlSeconds: 300 },
  proof: { types: UPLOAD_TYPES.proof, maxBytes: 20 * MB, perOwner: 10, urlTtlSeconds: 300 },
  product_image: { types: UPLOAD_TYPES.product_image, maxBytes: 15 * MB, perOwner: LIBRARY_IMAGES, urlTtlSeconds: 300 },
  category_image: { types: UPLOAD_TYPES.category_image, maxBytes: 15 * MB, perOwner: LIBRARY_IMAGES, urlTtlSeconds: 300 },
};

/** The `upload_limits` setting: per-purpose overrides of size, quota and URL lifetime. */
const Override = z.strictObject({
  maxBytes: z.number().int().min(1024).max(100 * MB).optional(),
  perOwner: z.number().int().min(1).max(LIBRARY_IMAGES).optional(),
  urlTtlSeconds: z.number().int().min(60).max(3600).optional(),
});
const Overrides = z.strictObject(Object.fromEntries(UPLOAD_PURPOSES.map((p) => [p, Override.optional()])) as Record<UploadPurpose, z.ZodOptional<typeof Override>>);

/**
 * Merges the owner's overrides over the defaults. An invalid setting is ignored as a whole (the
 * defaults apply), so a typo in the settings table can't open the limits up.
 */
export function resolveLimits(setting: unknown): { readonly limits: UploadLimits; readonly invalid: boolean } {
  if (setting === null || setting === undefined) return { limits: DEFAULT_UPLOAD_LIMITS, invalid: false };
  const parsed = Overrides.safeParse(setting);
  if (!parsed.success) return { limits: DEFAULT_UPLOAD_LIMITS, invalid: true };
  const merged = Object.fromEntries(UPLOAD_PURPOSES.map((p) => [p, { ...DEFAULT_UPLOAD_LIMITS[p], ...stripUndefined(parsed.data[p] ?? {}) }]));
  return { limits: merged as unknown as UploadLimits, invalid: false };
}

function stripUndefined<T extends object>(value: T): Partial<T> {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as Partial<T>;
}

/** Catalogue images are copied to the public bucket once verified (ADR 0013). */
export const isCatalogImage = (purpose: UploadPurpose): boolean => purpose === "product_image" || purpose === "category_image";

/** Pending uploads that never complete are purged after this. */
export const PENDING_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * Verified photos that aren't on an order follow the cart saved in the browser. One hour longer,
 * because the browser reports an otherwise unchanged cart at most once an hour.
 */
export const CART_PHOTO_TTL_MS = (CART_DAYS * 24 + 1) * 60 * 60 * 1000;

/** Bank slips are payment evidence: kept a year, whatever happens to the order's photos. */
export const SLIP_TTL_MS = 365 * 24 * 60 * 60 * 1000;
