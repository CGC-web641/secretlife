import "server-only";
import { and, count, desc, eq, lt, or, sql, type SQL } from "drizzle-orm";
import type { DbOrTx, Tx } from "@/server/db/client";
import { productReviews } from "@/server/db/schema";
import type { ReviewStatus } from "@/shared/schemas/reviews";
import type { Cursor } from "@/server/lib/pagination";
import type { NewReview, ReviewRecord, ReviewRepository } from "../ports";

type Row = typeof productReviews.$inferSelect;

const toRecord = (r: Row): ReviewRecord => ({
  id: r.id, productId: r.productId, customerId: r.customerId, rating: r.rating, comment: r.comment, authorName: r.authorName,
  verifiedBuyer: r.verifiedBuyer, status: r.status, authorBanned: r.authorBanned, createdAt: r.createdAt, updatedAt: r.updatedAt,
});

/** Shown on the product page: visible and the author not banned (`product_reviews_public_idx`). */
const shown = (productId: string): SQL | undefined =>
  and(eq(productReviews.productId, productId), eq(productReviews.status, "visible"), eq(productReviews.authorBanned, false));

const keysetAfter = (c: Cursor): SQL | undefined =>
  or(lt(productReviews.createdAt, c.createdAt), and(eq(productReviews.createdAt, c.createdAt), lt(productReviews.id, c.id)));

/** The only code that reads or writes `product_reviews`. */
export class DrizzleReviewRepository implements ReviewRepository {
  async upsert(tx: Tx, r: NewReview): Promise<{ review: ReviewRecord; created: boolean }> {
    const [row] = await tx.insert(productReviews)
      .values({
        id: r.id, productId: r.productId, customerId: r.customerId, rating: r.rating, comment: r.comment, authorName: r.authorName,
        verifiedBuyer: r.verifiedBuyer, status: "visible", authorBanned: false, createdAt: r.now, updatedAt: r.now,
      })
      .onConflictDoUpdate({
        target: [productReviews.productId, productReviews.customerId],
        set: { rating: r.rating, comment: r.comment, authorName: r.authorName, verifiedBuyer: r.verifiedBuyer, updatedAt: r.now },
      })
      .returning();
    if (!row) throw new Error("The review was not stored");
    return { review: toRecord(row), created: row.id === r.id };
  }

  async findMine(db: DbOrTx, productId: string, customerId: string): Promise<ReviewRecord | null> {
    const [row] = await db.select().from(productReviews)
      .where(and(eq(productReviews.productId, productId), eq(productReviews.customerId, customerId))).limit(1);
    return row ? toRecord(row) : null;
  }

  async listPublic(db: DbOrTx, productId: string, limit: number): Promise<readonly ReviewRecord[]> {
    const rows = await db.select().from(productReviews).where(shown(productId))
      .orderBy(desc(productReviews.updatedAt), desc(productReviews.id)).limit(limit);
    return rows.map(toRecord);
  }

  async ratingCounts(db: DbOrTx, productId: string): Promise<ReadonlyMap<number, number>> {
    const rows = await db.select({ rating: productReviews.rating, n: count() }).from(productReviews)
      .where(shown(productId)).groupBy(productReviews.rating);
    return new Map(rows.map((r) => [r.rating, r.n]));
  }

  async search(db: DbOrTx, f: Parameters<ReviewRepository["search"]>[1]): Promise<readonly ReviewRecord[]> {
    const where = [
      f.status ? eq(productReviews.status, f.status) : undefined,
      f.rating ? eq(productReviews.rating, f.rating) : undefined,
      f.cursor ? keysetAfter(f.cursor) : undefined,
    ];
    const rows = await db.select().from(productReviews).where(and(...where))
      .orderBy(desc(productReviews.createdAt), desc(productReviews.id)).limit(f.limit);
    return rows.map(toRecord);
  }

  async setStatus(tx: Tx, id: string, status: ReviewStatus, now: Date): Promise<{ productId: string } | null> {
    const [row] = await tx.update(productReviews).set({ status, updatedAt: now })
      .where(eq(productReviews.id, id)).returning({ productId: productReviews.productId });
    return row ?? null;
  }

  async setAuthorBanned(tx: Tx, customerId: string, banned: boolean): Promise<readonly string[]> {
    const rows = await tx.update(productReviews).set({ authorBanned: banned })
      .where(and(eq(productReviews.customerId, customerId), sql`${productReviews.authorBanned} <> ${banned}`))
      .returning({ productId: productReviews.productId });
    return rows.map((r) => r.productId);
  }

  async deleteForCustomer(tx: Tx, customerId: string): Promise<readonly string[]> {
    const rows = await tx.delete(productReviews).where(eq(productReviews.customerId, customerId)).returning({ productId: productReviews.productId });
    return rows.map((r) => r.productId);
  }

  async listForCustomer(db: DbOrTx, customerId: string): Promise<readonly ReviewRecord[]> {
    const rows = await db.select().from(productReviews).where(eq(productReviews.customerId, customerId)).orderBy(desc(productReviews.createdAt));
    return rows.map(toRecord);
  }
}
