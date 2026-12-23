import "server-only";
import type { DbOrTx, Tx } from "@/server/db/client";
import type { AffectedProductDto, OptionKind } from "./types";

export interface FrameSizeRecord {
  readonly id: string;
  readonly label: string;
  readonly widthIn: number;
  readonly heightIn: number;
  readonly basePriceCents: number;
  readonly active: boolean;
  readonly sort: number;
}

export interface FrameColourRecord {
  readonly id: string;
  readonly name: string;
  readonly hex: string;
  readonly surchargeCents: number;
  readonly active: boolean;
  readonly sort: number;
}

export interface FrameTypeRecord {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  /** Its price at each size it comes in; a size without a row doesn't offer this type. */
  readonly prices: readonly { readonly sizeId: string; readonly priceCents: number }[];
  readonly active: boolean;
  readonly sort: number;
}

export interface AddOnRecord {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly description: string;
  readonly priceCents: number;
  readonly active: boolean;
  readonly sort: number;
}

export type OptionRecord = FrameSizeRecord | FrameColourRecord | FrameTypeRecord | AddOnRecord;

/**
 * One option table (frame sizes, frame colours, frame types or add-ons). The same small contract
 * for each, so the service handles every kind with one code path.
 */
export interface OptionStore<R extends OptionRecord> {
  readonly kind: OptionKind;
  /** Audit `entity_type`. */
  readonly entityType: string;
  list(db: DbOrTx, options: { readonly activeOnly: boolean }): Promise<R[]>;
  find(db: DbOrTx, id: string): Promise<R | null>;
  nextSort(tx: Tx): Promise<number>;
  /** Insert or update by id. Returns false on a unique clash (label, name or code already used). */
  save(tx: Tx, record: R, now: Date): Promise<boolean>;
  /** Returns false when another table still references the row (Postgres refuses the delete). */
  delete(tx: Tx, id: string): Promise<boolean>;
}

/** Key/value business settings (the `settings` table). */
export interface StoreSettingsRepository {
  getIntegers(db: DbOrTx, keys: readonly string[]): Promise<Map<string, number>>;
  /** The raw JSON value of one setting, or null when it isn't set. */
  getJson(db: DbOrTx, key: string): Promise<unknown>;
  /** Inserts or replaces one setting. */
  setJson(tx: Tx, key: string, value: unknown, meta: { readonly now: Date; readonly by: string | null }): Promise<void>;
}

/** Catalogue images by upload id. Implemented by the uploads module (it owns the files). */
export interface CatalogImageUrls {
  /** The public URL, or null unless it is a verified catalogue image (never a customer's file). */
  catalogImageUrl(uploadId: string): Promise<string | null>;
}

/**
 * Which products use a size, colour or frame type. Implemented by the catalog module (it owns the product
 * tables) and handed in by the composition root.
 */
export interface OptionUsage {
  productsUsingOption(db: DbOrTx, kind: "size" | "colour" | "frame_type", id: string, options: { readonly activeOnly: boolean }): Promise<AffectedProductDto[]>;
}
