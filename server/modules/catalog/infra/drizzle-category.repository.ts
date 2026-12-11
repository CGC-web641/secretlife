import "server-only";
import { and, asc, count, eq, max, ne } from "drizzle-orm";
import type { DbOrTx, Tx } from "@/server/db/client";
import { categories, productCategories } from "@/server/db/schema";
import type { CategoryRecord, CategoryRepository } from "../ports";
import { toCategoryRecord } from "./rows";

export class DrizzleCategoryRepository implements CategoryRepository {
  async listWithCounts(db: DbOrTx): Promise<(CategoryRecord & { readonly productCount: number })[]> {
    const [rows, counts] = await Promise.all([
      db.select().from(categories).orderBy(asc(categories.sort), asc(categories.name)),
      db.select({ categoryId: productCategories.categoryId, n: count() }).from(productCategories).groupBy(productCategories.categoryId),
    ]);
    const byId = new Map(counts.map((c) => [c.categoryId, c.n]));
    return rows.map((r) => ({ ...toCategoryRecord(r), productCount: byId.get(r.id) ?? 0 }));
  }

  async find(db: DbOrTx, id: string): Promise<CategoryRecord | null> {
    const [row] = await db.select().from(categories).where(eq(categories.id, id));
    return row ? toCategoryRecord(row) : null;
  }

  async slugTaken(db: DbOrTx, slug: string, exceptId: string | null): Promise<boolean> {
    const [row] = await db.select({ id: categories.id }).from(categories)
      .where(exceptId ? and(eq(categories.slug, slug), ne(categories.id, exceptId)) : eq(categories.slug, slug));
    return row !== undefined;
  }

  async nextSort(tx: Tx): Promise<number> {
    const [row] = await tx.select({ value: max(categories.sort) }).from(categories);
    return (row?.value ?? -1) + 1;
  }

  async save(tx: Tx, r: CategoryRecord, now: Date): Promise<void> {
    const { id, ...fields } = r;
    const values = { ...fields, updatedAt: now };
    await tx.insert(categories).values({ id, createdAt: now, ...values }).onConflictDoUpdate({ target: categories.id, set: values });
  }

  async setSorts(tx: Tx, ids: readonly string[], now: Date): Promise<void> {
    for (const [sort, id] of ids.entries()) {
      await tx.update(categories).set({ sort, updatedAt: now }).where(eq(categories.id, id));
    }
  }

  async allIds(tx: Tx): Promise<string[]> {
    const rows = await tx.select({ id: categories.id }).from(categories).for("update");
    return rows.map((r) => r.id);
  }

  async countProducts(db: DbOrTx, id: string): Promise<number> {
    const [row] = await db.select({ n: count() }).from(productCategories).where(eq(productCategories.categoryId, id));
    return row?.n ?? 0;
  }

  async delete(tx: Tx, id: string): Promise<void> {
    await tx.delete(categories).where(eq(categories.id, id));
  }
}
