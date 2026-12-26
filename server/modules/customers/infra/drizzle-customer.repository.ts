import "server-only";
import { and, eq, isNotNull, sql } from "drizzle-orm";
import type { DbOrTx, Tx } from "@/server/db/client";
import { customers } from "@/server/db/schema";
import type { CustomerId } from "@/server/domain/ids";
import type { AnonymisedCustomer, CustomerRecord, CustomerRepository, NewCustomer } from "../ports";

type Row = typeof customers.$inferSelect;

export function toCustomerRecord(row: Row): CustomerRecord {
  return {
    id: row.id as CustomerId,
    email: row.email,
    emailVerifiedAt: row.emailVerifiedAt,
    fullName: row.fullName,
    passwordHash: row.passwordHash,
    status: row.status,
    banReason: row.banReason,
    marketingConsentAt: row.marketingConsentAt,
    termsVersion: row.termsVersion,
    termsAcceptedAt: row.termsAcceptedAt,
    privacyVersion: row.privacyVersion,
    lastLoginAt: row.lastLoginAt,
    createdAt: row.createdAt,
  };
}

/** Postgres unique_violation, possibly wrapped by the driver or Drizzle. */
export function isUniqueViolation(error: unknown): boolean {
  for (let current: unknown = error; current instanceof Object; current = (current as { cause?: unknown }).cause) {
    if ((current as { code?: unknown }).code === "23505") return true;
  }
  return false;
}

export class DrizzleCustomerRepository implements CustomerRepository {
  async findById(db: DbOrTx, id: CustomerId): Promise<CustomerRecord | null> {
    const [row] = await db.select().from(customers).where(eq(customers.id, id));
    return row ? toCustomerRecord(row) : null;
  }

  async findByEmail(db: DbOrTx, email: string): Promise<CustomerRecord | null> {
    const [row] = await db.select().from(customers).where(eq(customers.email, email.toLowerCase()));
    return row ? toCustomerRecord(row) : null;
  }

  async insert(tx: Tx, c: NewCustomer): Promise<boolean> {
    const rows = await tx
      .insert(customers)
      .values({
        id: c.id, email: c.email.toLowerCase(), fullName: c.fullName, passwordHash: c.passwordHash,
        termsVersion: c.termsVersion, termsAcceptedAt: c.now, privacyVersion: c.privacyVersion,
        marketingConsentAt: c.marketingConsentVersion === null ? null : c.now,
        marketingConsentVersion: c.marketingConsentVersion,
        createdAt: c.now, updatedAt: c.now,
      })
      .onConflictDoNothing({ target: customers.email })
      .returning({ id: customers.id });
    return rows.length === 1;
  }

  async markEmailVerified(tx: Tx, id: CustomerId, now: Date): Promise<void> {
    await tx
      .update(customers)
      .set({ emailVerifiedAt: sql`coalesce(${customers.emailVerifiedAt}, ${now})`, updatedAt: now })
      .where(eq(customers.id, id));
  }

  async recordLogin(tx: Tx, id: CustomerId, now: Date): Promise<void> {
    await tx.update(customers).set({ lastLoginAt: now, failedLogins: 0, updatedAt: now }).where(eq(customers.id, id));
  }

  async recordFailedLogin(tx: Tx, id: CustomerId, now: Date): Promise<void> {
    await tx
      .update(customers)
      .set({ failedLogins: sql`${customers.failedLogins} + 1`, updatedAt: now })
      .where(eq(customers.id, id));
  }

  async setPassword(tx: Tx, id: CustomerId, passwordHash: string, now: Date): Promise<void> {
    await tx.update(customers).set({ passwordHash, updatedAt: now }).where(eq(customers.id, id));
  }

  async setName(tx: Tx, id: CustomerId, fullName: string, now: Date): Promise<void> {
    await tx.update(customers).set({ fullName, updatedAt: now }).where(eq(customers.id, id));
  }

  async setEmail(tx: Tx, id: CustomerId, email: string, now: Date): Promise<boolean> {
    try {
      // A savepoint, so a clash leaves the caller's transaction usable.
      await tx.transaction(async (inner) => {
        await inner.update(customers).set({ email: email.toLowerCase(), emailVerifiedAt: now, updatedAt: now }).where(eq(customers.id, id));
      });
      return true;
    } catch (error) {
      if (isUniqueViolation(error)) return false;
      throw error;
    }
  }

  async setMarketingConsent(tx: Tx, id: CustomerId, version: string | null, now: Date): Promise<void> {
    await tx
      .update(customers)
      .set({ marketingConsentAt: version === null ? null : now, marketingConsentVersion: version, updatedAt: now })
      .where(eq(customers.id, id));
  }

  async listOptedIn(db: DbOrTx): Promise<readonly { readonly id: string; readonly email: string }[]> {
    return db
      .select({ id: customers.id, email: customers.email })
      .from(customers)
      .where(and(eq(customers.status, "active"), isNotNull(customers.emailVerifiedAt), isNotNull(customers.marketingConsentAt)))
      .orderBy(customers.id);
  }

  async anonymise(tx: Tx, id: CustomerId, r: AnonymisedCustomer, now: Date): Promise<void> {
    await tx
      .update(customers)
      .set({
        email: r.email, fullName: r.fullName, passwordHash: r.passwordHash, status: "deleted", deletedAt: now, banReason: null,
        marketingConsentAt: null, marketingConsentVersion: null, lastLoginAt: null, updatedAt: now,
      })
      .where(and(eq(customers.id, id), sql`${customers.status} <> 'deleted'`));
  }
}
