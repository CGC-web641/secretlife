import "server-only";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
import type { DbOrTx, Tx } from "@/server/db/client";
import { customerSessions } from "@/server/db/schema";
import type { CustomerId } from "@/server/domain/ids";
import type { CustomerSessionRecord, CustomerSessionRepository, NewCustomerSession } from "../ports";

type Row = typeof customerSessions.$inferSelect;

function toRecord(row: Row): CustomerSessionRecord {
  return {
    id: row.id,
    customerId: row.customerId as CustomerId,
    ip: row.ip,
    userAgent: row.userAgent,
    createdAt: row.createdAt,
    lastSeenAt: row.lastSeenAt,
    expiresAt: row.expiresAt,
    revokedAt: row.revokedAt,
  };
}

export class DrizzleCustomerSessionRepository implements CustomerSessionRepository {
  async insert(tx: Tx, s: NewCustomerSession): Promise<void> {
    await tx.insert(customerSessions).values({
      id: s.id, idHash: s.idHash, customerId: s.customerId, ip: s.ip, userAgent: s.userAgent,
      createdAt: s.now, lastSeenAt: s.now, expiresAt: s.expiresAt,
    });
  }

  async findByIdHash(db: DbOrTx, idHash: string): Promise<CustomerSessionRecord | null> {
    const [row] = await db.select().from(customerSessions).where(eq(customerSessions.idHash, idHash));
    return row ? toRecord(row) : null;
  }

  async listLive(db: DbOrTx, customerId: CustomerId, now: Date): Promise<CustomerSessionRecord[]> {
    const rows = await db
      .select()
      .from(customerSessions)
      .where(and(eq(customerSessions.customerId, customerId), isNull(customerSessions.revokedAt), gt(customerSessions.expiresAt, now)))
      .orderBy(desc(customerSessions.lastSeenAt));
    return rows.map(toRecord);
  }

  async touch(db: DbOrTx, id: string, now: Date): Promise<void> {
    await db.update(customerSessions).set({ lastSeenAt: now }).where(and(eq(customerSessions.id, id), isNull(customerSessions.revokedAt)));
  }

  async revoke(tx: Tx, customerId: CustomerId, id: string, now: Date): Promise<boolean> {
    const rows = await tx
      .update(customerSessions)
      .set({ revokedAt: now })
      .where(and(eq(customerSessions.id, id), eq(customerSessions.customerId, customerId), isNull(customerSessions.revokedAt)))
      .returning({ id: customerSessions.id });
    return rows.length === 1;
  }

  async revokeAllForCustomer(tx: Tx, customerId: CustomerId, now: Date): Promise<void> {
    await tx
      .update(customerSessions)
      .set({ revokedAt: now })
      .where(and(eq(customerSessions.customerId, customerId), isNull(customerSessions.revokedAt)));
  }
}
