import "server-only";
import { and, desc, eq, inArray } from "drizzle-orm";
import type { DbOrTx } from "@/server/db/client";
import { uploads } from "@/server/db/schema";
import type { CatalogImageSource, CatalogUpload } from "../ports";

const columns = { id: uploads.id, key: uploads.key, purpose: uploads.purpose, status: uploads.status, originalName: uploads.originalName };

/** Read-only view of catalogue images in `uploads` (ADR 0009: until the uploads module exists). */
export class DrizzleCatalogImageSource implements CatalogImageSource {
  async findMany(db: DbOrTx, ids: readonly string[]): Promise<CatalogUpload[]> {
    if (ids.length === 0) return [];
    return db.select(columns).from(uploads).where(inArray(uploads.id, [...ids]));
  }

  async library(db: DbOrTx, limit: number): Promise<CatalogUpload[]> {
    return db.select(columns).from(uploads)
      .where(and(inArray(uploads.purpose, ["product_image", "category_image"]), eq(uploads.status, "verified")))
      .orderBy(desc(uploads.createdAt), desc(uploads.id))
      .limit(limit);
  }
}
