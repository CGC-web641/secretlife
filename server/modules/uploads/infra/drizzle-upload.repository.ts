import "server-only";
import { and, asc, count, eq, gt, inArray, isNotNull, isNull, lte, ne, or } from "drizzle-orm";
import type { DbOrTx, Tx } from "@/server/db/client";
import { uploads } from "@/server/db/schema";
import type { UploadPurpose } from "@/shared/schemas/uploads";
import type { Owner, UploadRecord, UploadRepository, VerifiedFields } from "../ports";

type Row = typeof uploads.$inferSelect;

const toRecord = (row: Row): UploadRecord => ({ ...row });

export class DrizzleUploadRepository implements UploadRepository {
  async insert(tx: Tx, record: UploadRecord): Promise<void> {
    await tx.insert(uploads).values(record);
  }

  async find(db: DbOrTx, id: string): Promise<UploadRecord | null> {
    const [row] = await db.select().from(uploads).where(eq(uploads.id, id));
    return row ? toRecord(row) : null;
  }

  async findMany(db: DbOrTx, ids: readonly string[]): Promise<UploadRecord[]> {
    if (ids.length === 0) return [];
    return (await db.select().from(uploads).where(inArray(uploads.id, [...ids]))).map(toRecord);
  }

  async countLive(db: DbOrTx, owner: Owner, purpose: UploadPurpose): Promise<number> {
    const [row] = await db.select({ n: count() }).from(uploads).where(
      and(eq(uploads.ownerType, owner.type), eq(uploads.ownerRef, owner.ref), eq(uploads.purpose, purpose), inArray(uploads.status, ["pending", "verified"])),
    );
    return row?.n ?? 0;
  }

  async markVerified(tx: Tx, id: string, fields: VerifiedFields): Promise<boolean> {
    const rows = await tx.update(uploads).set({ ...fields, status: "verified" })
      .where(and(eq(uploads.id, id), eq(uploads.status, "pending"))).returning({ id: uploads.id });
    return rows.length === 1;
  }

  async markRejected(tx: Tx, id: string, reason: string): Promise<boolean> {
    const rows = await tx.update(uploads).set({ status: "rejected", rejectReason: reason, deleteAfter: null })
      .where(and(eq(uploads.id, id), eq(uploads.status, "pending"))).returning({ id: uploads.id });
    return rows.length === 1;
  }

  async reassign(tx: Tx, ids: readonly string[], from: Owner, to: Owner): Promise<number> {
    if (ids.length === 0) return 0;
    const rows = await tx.update(uploads).set({ ownerType: to.type, ownerRef: to.ref, deleteAfter: null })
      .where(and(inArray(uploads.id, [...ids]), eq(uploads.status, "verified"), eq(uploads.ownerType, from.type), eq(uploads.ownerRef, from.ref)))
      .returning({ id: uploads.id });
    return rows.length;
  }

  async scheduleDeletion(tx: Tx, ownerRef: string, after: Date, slipsAfter: Date): Promise<number> {
    const live = and(eq(uploads.ownerRef, ownerRef), ne(uploads.status, "deleted"));
    const files = await tx.update(uploads).set({ deleteAfter: after }).where(and(live, ne(uploads.purpose, "slip"))).returning({ id: uploads.id });
    const slips = await tx.update(uploads).set({ deleteAfter: slipsAfter }).where(and(live, eq(uploads.purpose, "slip"))).returning({ id: uploads.id });
    return files.length + slips.length;
  }

  async rescheduleCartPhotos(tx: Tx, cartId: string, ids: readonly string[], when: { readonly now: Date; readonly after: Date }): Promise<number> {
    if (ids.length === 0) return 0;
    const rows = await tx.update(uploads).set({ deleteAfter: when.after })
      .where(and(
        inArray(uploads.id, [...ids]), eq(uploads.ownerType, "cart"), eq(uploads.ownerRef, cartId), eq(uploads.purpose, "photo"), eq(uploads.status, "verified"),
        or(isNull(uploads.deleteAfter), gt(uploads.deleteAfter, when.now)),
      ))
      .returning({ id: uploads.id });
    return rows.length;
  }

  async due(db: DbOrTx, now: Date, limit: number): Promise<UploadRecord[]> {
    const rows = await db.select().from(uploads)
      .where(and(ne(uploads.status, "deleted"), isNotNull(uploads.deleteAfter), lte(uploads.deleteAfter, now)))
      .orderBy(asc(uploads.deleteAfter), asc(uploads.id))
      .limit(limit);
    return rows.map(toRecord);
  }

  async markDeleted(tx: Tx, id: string): Promise<boolean> {
    const rows = await tx.update(uploads).set({ status: "deleted", deleteAfter: null })
      .where(and(eq(uploads.id, id), ne(uploads.status, "deleted"))).returning({ id: uploads.id });
    return rows.length === 1;
  }
}
