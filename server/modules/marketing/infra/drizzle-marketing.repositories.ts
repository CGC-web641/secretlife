import "server-only";
import { and, desc, eq, inArray, isNotNull, isNull, lt, sql } from "drizzle-orm";
import type { DbOrTx, Tx } from "@/server/db/client";
import { emailCampaigns as c, newsletterSubscribers as s } from "@/server/db/schema";
import type { AudienceMember, CampaignRecord, CampaignRepository, SubscriberRecord, SubscriberRepository } from "../ports";

const ACTIVE = and(isNotNull(s.confirmedAt), isNull(s.unsubscribedAt));

export class DrizzleSubscriberRepository implements SubscriberRepository {
  async findById(db: DbOrTx, id: string): Promise<SubscriberRecord | null> {
    return (await db.select().from(s).where(eq(s.id, id)).limit(1))[0] ?? null;
  }

  async findByEmail(db: DbOrTx, email: string): Promise<SubscriberRecord | null> {
    return (await db.select().from(s).where(eq(s.email, email)).limit(1))[0] ?? null;
  }

  async request(tx: Tx, r: Parameters<SubscriberRepository["request"]>[1]): Promise<string> {
    const request = { consentVersion: r.version, consentWording: r.wording, requestedAt: r.now, updatedAt: r.now };
    const [row] = await tx
      .insert(s)
      .values({ id: r.id, email: r.email, createdAt: r.now, ...request })
      .onConflictDoUpdate({ target: s.email, set: request })
      .returning({ id: s.id });
    return row?.id ?? r.id;
  }

  async confirm(tx: Tx, id: string, now: Date): Promise<void> {
    await tx.update(s).set({ confirmedAt: now, unsubscribedAt: null, updatedAt: now }).where(eq(s.id, id));
  }

  async unsubscribe(tx: Tx, email: string, now: Date): Promise<boolean> {
    const rows = await tx.update(s).set({ unsubscribedAt: now, updatedAt: now }).where(and(eq(s.email, email), ACTIVE)).returning({ id: s.id });
    return rows.length > 0;
  }

  async remove(tx: Tx, email: string): Promise<void> {
    await tx.delete(s).where(eq(s.email, email));
  }

  async active(db: DbOrTx): Promise<readonly AudienceMember[]> {
    return db.select({ id: s.id, email: s.email }).from(s).where(ACTIVE).orderBy(s.id);
  }

  async deleteUnconfirmed(db: DbOrTx, before: Date, limit: number): Promise<number> {
    const due = db.select({ id: s.id }).from(s).where(and(isNull(s.confirmedAt), lt(s.requestedAt, before))).limit(limit);
    return (await db.delete(s).where(inArray(s.id, due)).returning({ id: s.id })).length;
  }
}

export class DrizzleCampaignRepository implements CampaignRepository {
  async insert(tx: Tx, { by, now, ...campaign }: Parameters<CampaignRepository["insert"]>[1]): Promise<boolean> {
    const rows = await tx.insert(c).values({ ...campaign, sent: 0, createdBy: by, createdAt: now }).onConflictDoNothing({ target: c.id }).returning({ id: c.id });
    return rows.length > 0;
  }

  async find(db: DbOrTx, id: string): Promise<CampaignRecord | null> {
    return (await db.select().from(c).where(eq(c.id, id)).limit(1))[0] ?? null;
  }

  async newest(db: DbOrTx, limit: number): Promise<readonly CampaignRecord[]> {
    return db.select().from(c).orderBy(desc(c.createdAt), desc(c.id)).limit(limit);
  }

  async countSent(db: DbOrTx, id: string): Promise<void> {
    await db.update(c).set({ sent: sql`${c.sent} + 1` }).where(eq(c.id, id));
  }

  async stop(tx: Tx, id: string, now: Date): Promise<boolean> {
    const rows = await tx.update(c).set({ stoppedAt: now }).where(and(eq(c.id, id), isNull(c.stoppedAt))).returning({ id: c.id });
    return rows.length > 0;
  }
}
