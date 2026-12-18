import "server-only";
import { asc, eq, max } from "drizzle-orm";
import type { DbOrTx, Tx } from "@/server/db/client";
import { addOns, frameColours, frameSizes } from "@/server/db/schema";
import { isReferencedRowViolation, isUniqueViolation } from "@/server/lib/pg-errors";
import type { AddOnRecord, FrameColourRecord, FrameSizeRecord, OptionStore } from "../ports";

/**
 * Runs a write inside a savepoint and reports a constraint clash as `false`. The savepoint keeps
 * the surrounding transaction usable (Postgres aborts a transaction after a failed statement).
 */
async function attempt(tx: Tx, work: (sp: Tx) => Promise<unknown>, clash: (e: unknown) => boolean): Promise<boolean> {
  try {
    await tx.transaction(async (sp) => {
      await work(sp);
    });
    return true;
  } catch (error) {
    if (clash(error)) return false;
    throw error;
  }
}

type SizeRow = typeof frameSizes.$inferSelect;
const toSize = (r: SizeRow): FrameSizeRecord => ({
  id: r.id, label: r.label, widthIn: Number(r.widthIn), heightIn: Number(r.heightIn), basePriceCents: r.basePriceCents, active: r.active, sort: r.sort,
});

export class DrizzleFrameSizeRepository implements OptionStore<FrameSizeRecord> {
  readonly kind = "size" as const;
  readonly entityType = "frame_size";

  async list(db: DbOrTx, options: { readonly activeOnly: boolean }): Promise<FrameSizeRecord[]> {
    const rows = await db.select().from(frameSizes).where(options.activeOnly ? eq(frameSizes.active, true) : undefined).orderBy(asc(frameSizes.sort), asc(frameSizes.label));
    return rows.map(toSize);
  }

  async find(db: DbOrTx, id: string): Promise<FrameSizeRecord | null> {
    const [row] = await db.select().from(frameSizes).where(eq(frameSizes.id, id));
    return row ? toSize(row) : null;
  }

  async nextSort(tx: Tx): Promise<number> {
    const [row] = await tx.select({ value: max(frameSizes.sort) }).from(frameSizes);
    return (row?.value ?? -1) + 1;
  }

  save(tx: Tx, r: FrameSizeRecord, now: Date): Promise<boolean> {
    const values = { label: r.label, widthIn: r.widthIn.toFixed(2), heightIn: r.heightIn.toFixed(2), basePriceCents: r.basePriceCents, active: r.active, sort: r.sort, updatedAt: now };
    return attempt(tx, (sp) => sp.insert(frameSizes).values({ id: r.id, createdAt: now, ...values }).onConflictDoUpdate({ target: frameSizes.id, set: values }), isUniqueViolation);
  }

  delete(tx: Tx, id: string): Promise<boolean> {
    return attempt(tx, (sp) => sp.delete(frameSizes).where(eq(frameSizes.id, id)), isReferencedRowViolation);
  }
}

type ColourRow = typeof frameColours.$inferSelect;
const toColour = (r: ColourRow): FrameColourRecord => ({ id: r.id, name: r.name, hex: r.hex, surchargeCents: r.surchargeCents, active: r.active, sort: r.sort });

export class DrizzleFrameColourRepository implements OptionStore<FrameColourRecord> {
  readonly kind = "colour" as const;
  readonly entityType = "frame_colour";

  async list(db: DbOrTx, options: { readonly activeOnly: boolean }): Promise<FrameColourRecord[]> {
    const rows = await db.select().from(frameColours).where(options.activeOnly ? eq(frameColours.active, true) : undefined).orderBy(asc(frameColours.sort), asc(frameColours.name));
    return rows.map(toColour);
  }

  async find(db: DbOrTx, id: string): Promise<FrameColourRecord | null> {
    const [row] = await db.select().from(frameColours).where(eq(frameColours.id, id));
    return row ? toColour(row) : null;
  }

  async nextSort(tx: Tx): Promise<number> {
    const [row] = await tx.select({ value: max(frameColours.sort) }).from(frameColours);
    return (row?.value ?? -1) + 1;
  }

  save(tx: Tx, r: FrameColourRecord, now: Date): Promise<boolean> {
    const values = { name: r.name, hex: r.hex.toLowerCase(), surchargeCents: r.surchargeCents, active: r.active, sort: r.sort, updatedAt: now };
    return attempt(tx, (sp) => sp.insert(frameColours).values({ id: r.id, createdAt: now, ...values }).onConflictDoUpdate({ target: frameColours.id, set: values }), isUniqueViolation);
  }

  delete(tx: Tx, id: string): Promise<boolean> {
    return attempt(tx, (sp) => sp.delete(frameColours).where(eq(frameColours.id, id)), isReferencedRowViolation);
  }
}

type AddOnRow = typeof addOns.$inferSelect;
const toAddOn = (r: AddOnRow): AddOnRecord => ({
  id: r.id, code: r.code, name: r.name, description: r.description, priceCents: r.priceCents, active: r.active, sort: r.sort,
});

export class DrizzleAddOnRepository implements OptionStore<AddOnRecord> {
  readonly kind = "add_on" as const;
  readonly entityType = "add_on";

  async list(db: DbOrTx, options: { readonly activeOnly: boolean }): Promise<AddOnRecord[]> {
    const rows = await db.select().from(addOns).where(options.activeOnly ? eq(addOns.active, true) : undefined).orderBy(asc(addOns.sort), asc(addOns.name));
    return rows.map(toAddOn);
  }

  async find(db: DbOrTx, id: string): Promise<AddOnRecord | null> {
    const [row] = await db.select().from(addOns).where(eq(addOns.id, id));
    return row ? toAddOn(row) : null;
  }

  async nextSort(tx: Tx): Promise<number> {
    const [row] = await tx.select({ value: max(addOns.sort) }).from(addOns);
    return (row?.value ?? -1) + 1;
  }

  save(tx: Tx, r: AddOnRecord, now: Date): Promise<boolean> {
    const values = { code: r.code, name: r.name, description: r.description, priceCents: r.priceCents, active: r.active, sort: r.sort, updatedAt: now };
    return attempt(tx, (sp) => sp.insert(addOns).values({ id: r.id, createdAt: now, ...values }).onConflictDoUpdate({ target: addOns.id, set: values }), isUniqueViolation);
  }

  delete(tx: Tx, id: string): Promise<boolean> {
    return attempt(tx, (sp) => sp.delete(addOns).where(eq(addOns.id, id)), isReferencedRowViolation);
  }
}
