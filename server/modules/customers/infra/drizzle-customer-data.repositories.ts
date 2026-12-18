import "server-only";
import { and, asc, desc, eq, isNull, lt, sql } from "drizzle-orm";
import type { DbOrTx, Tx } from "@/server/db/client";
import { consents, customerAddresses, emailOtps } from "@/server/db/schema";
import type { CustomerId } from "@/server/domain/ids";
import type { OtpPurpose } from "../domain/otp";
import type {
  AddressFields,
  AddressRecord,
  AddressRepository,
  ConsentRecord,
  ConsentRepository,
  NewOtp,
  OtpRecord,
  OtpRepository,
} from "../ports";

type OtpRow = typeof emailOtps.$inferSelect;

function toOtp(row: OtpRow): OtpRecord {
  return {
    id: row.id, email: row.email, customerId: row.customerId as CustomerId | null, purpose: row.purpose,
    codeHash: row.codeHash, attempts: row.attempts, maxAttempts: row.maxAttempts,
    expiresAt: row.expiresAt, consumedAt: row.consumedAt, createdAt: row.createdAt,
  };
}

export class DrizzleOtpRepository implements OtpRepository {
  async insert(tx: Tx, o: NewOtp): Promise<void> {
    await tx.insert(emailOtps).values({
      id: o.id, email: o.email, customerId: o.customerId, purpose: o.purpose, codeHash: o.codeHash,
      maxAttempts: o.maxAttempts, expiresAt: o.expiresAt, ip: o.ip, createdAt: o.now,
    });
  }

  async findLatest(db: DbOrTx, email: string, purpose: OtpPurpose): Promise<OtpRecord | null> {
    const [row] = await db
      .select()
      .from(emailOtps)
      .where(and(eq(emailOtps.email, email), eq(emailOtps.purpose, purpose)))
      .orderBy(desc(emailOtps.createdAt), desc(emailOtps.id))
      .limit(1);
    return row ? toOtp(row) : null;
  }

  async recordWrongAttempt(tx: Tx, id: string): Promise<void> {
    await tx
      .update(emailOtps)
      .set({ attempts: sql`${emailOtps.attempts} + 1` })
      .where(and(eq(emailOtps.id, id), lt(emailOtps.attempts, emailOtps.maxAttempts)));
  }

  async consume(tx: Tx, id: string, now: Date): Promise<boolean> {
    const rows = await tx
      .update(emailOtps)
      .set({ consumedAt: now })
      .where(and(eq(emailOtps.id, id), isNull(emailOtps.consumedAt)))
      .returning({ id: emailOtps.id });
    return rows.length === 1;
  }
}

type AddressRow = typeof customerAddresses.$inferSelect;

function toAddress(row: AddressRow): AddressRecord {
  return {
    id: row.id, customerId: row.customerId as CustomerId, label: row.label, recipientName: row.recipientName,
    line1: row.line1, line2: row.line2, city: row.city, district: row.district, postalCode: row.postalCode,
    isDefault: row.isDefault, createdAt: row.createdAt,
  };
}

const owned = (customerId: CustomerId, id: string) => and(eq(customerAddresses.id, id), eq(customerAddresses.customerId, customerId));

export class DrizzleAddressRepository implements AddressRepository {
  async listForCustomer(db: DbOrTx, customerId: CustomerId): Promise<AddressRecord[]> {
    const rows = await db
      .select()
      .from(customerAddresses)
      .where(eq(customerAddresses.customerId, customerId))
      .orderBy(desc(customerAddresses.isDefault), asc(customerAddresses.createdAt), asc(customerAddresses.id));
    return rows.map(toAddress);
  }

  async findForCustomer(db: DbOrTx, customerId: CustomerId, id: string): Promise<AddressRecord | null> {
    const [row] = await db.select().from(customerAddresses).where(owned(customerId, id));
    return row ? toAddress(row) : null;
  }

  async insert(tx: Tx, a: AddressFields & { readonly id: string; readonly customerId: CustomerId; readonly isDefault: boolean; readonly now: Date }): Promise<void> {
    await tx.insert(customerAddresses).values({
      id: a.id, customerId: a.customerId, label: a.label, recipientName: a.recipientName, line1: a.line1, line2: a.line2,
      city: a.city, district: a.district, postalCode: a.postalCode, isDefault: a.isDefault, createdAt: a.now, updatedAt: a.now,
    });
  }

  async update(tx: Tx, customerId: CustomerId, change: { readonly id: string; readonly fields: AddressFields; readonly now: Date }): Promise<boolean> {
    const rows = await tx
      .update(customerAddresses)
      .set({ ...change.fields, updatedAt: change.now })
      .where(owned(customerId, change.id))
      .returning({ id: customerAddresses.id });
    return rows.length === 1;
  }

  async remove(tx: Tx, customerId: CustomerId, id: string): Promise<boolean> {
    const rows = await tx.delete(customerAddresses).where(owned(customerId, id)).returning({ id: customerAddresses.id });
    return rows.length === 1;
  }

  async setDefault(tx: Tx, customerId: CustomerId, id: string | null, now: Date): Promise<void> {
    // Clear first: the partial unique index allows only one default per customer at a time.
    await tx
      .update(customerAddresses)
      .set({ isDefault: false, updatedAt: now })
      .where(and(eq(customerAddresses.customerId, customerId), eq(customerAddresses.isDefault, true)));
    if (id !== null) await tx.update(customerAddresses).set({ isDefault: true, updatedAt: now }).where(owned(customerId, id));
  }

  async removeAllForCustomer(tx: Tx, customerId: CustomerId): Promise<void> {
    await tx.delete(customerAddresses).where(eq(customerAddresses.customerId, customerId));
  }
}

export class DrizzleConsentRepository implements ConsentRepository {
  async grantMarketing(tx: Tx, g: { readonly id: string; readonly customerId: CustomerId; readonly version: string; readonly wording: string; readonly now: Date }): Promise<void> {
    await tx
      .insert(consents)
      .values({ id: g.id, customerId: g.customerId, purpose: "marketing_email", version: g.version, wording: g.wording, grantedAt: g.now, createdAt: g.now })
      .onConflictDoNothing();
  }

  async withdrawMarketing(tx: Tx, customerId: CustomerId, now: Date): Promise<void> {
    await tx
      .update(consents)
      .set({ withdrawnAt: now })
      .where(and(eq(consents.customerId, customerId), eq(consents.purpose, "marketing_email"), isNull(consents.withdrawnAt)));
  }

  async withdrawAll(tx: Tx, customerId: CustomerId, now: Date): Promise<void> {
    await tx.update(consents).set({ withdrawnAt: now }).where(and(eq(consents.customerId, customerId), isNull(consents.withdrawnAt)));
  }

  async listForCustomer(db: DbOrTx, customerId: CustomerId): Promise<ConsentRecord[]> {
    const rows = await db.select().from(consents).where(eq(consents.customerId, customerId)).orderBy(asc(consents.grantedAt));
    return rows.map((row) => ({
      purpose: row.purpose, version: row.version, wording: row.wording,
      grantedAt: row.grantedAt, withdrawnAt: row.withdrawnAt, orderId: row.orderId,
    }));
  }
}
