import "server-only";
import { and, asc, desc, eq, inArray, sum } from "drizzle-orm";
import type { DbOrTx, Tx } from "@/server/db/client";
import { bankVerifications, paymentAttempts, paymentEvents, refunds } from "@/server/db/schema";
import type { AttemptRecord, PaymentEventRecord, PaymentRepository, RefundRecord } from "../ports";
import type { AttemptStatus, Change } from "../state";

const attemptColumns = {
  id: paymentAttempts.id, orderId: paymentAttempts.orderId, attemptNo: paymentAttempts.attemptNo,
  payhereOrderId: paymentAttempts.payhereOrderId, amountCents: paymentAttempts.amountCents, amountStr: paymentAttempts.amountStr,
  status: paymentAttempts.status, payherePaymentId: paymentAttempts.payherePaymentId, createdAt: paymentAttempts.createdAt,
};

/** Attempts, events, refunds and bank verifications (the payments module's tables). */
export class DrizzlePaymentRepository implements PaymentRepository {
  async lastAttempt(db: DbOrTx, orderId: string): Promise<AttemptRecord | null> {
    const [row] = await db.select(attemptColumns).from(paymentAttempts).where(eq(paymentAttempts.orderId, orderId)).orderBy(desc(paymentAttempts.attemptNo)).limit(1);
    return row ?? null;
  }

  async findAttempt(db: DbOrTx, attemptId: string): Promise<AttemptRecord | null> {
    const [row] = await db.select(attemptColumns).from(paymentAttempts).where(eq(paymentAttempts.id, attemptId));
    return row ?? null;
  }

  async findAttemptByPayhereOrderId(db: DbOrTx, payhereOrderId: string): Promise<AttemptRecord | null> {
    const [row] = await db.select(attemptColumns).from(paymentAttempts).where(eq(paymentAttempts.payhereOrderId, payhereOrderId));
    return row ?? null;
  }

  async lockPaidAttempt(tx: Tx, orderId: string): Promise<AttemptRecord | null> {
    const [row] = await tx
      .select(attemptColumns)
      .from(paymentAttempts)
      .where(and(eq(paymentAttempts.orderId, orderId), eq(paymentAttempts.status, "success")))
      .orderBy(desc(paymentAttempts.attemptNo))
      .limit(1)
      .for("update");
    return row ?? null;
  }

  async insertAttempt(tx: Tx, attempt: Omit<AttemptRecord, "status" | "payherePaymentId">): Promise<void> {
    await tx.insert(paymentAttempts).values({ ...attempt, currency: "LKR", status: "pending", updatedAt: attempt.createdAt });
  }

  async changeAttemptStatus(tx: Tx, attemptId: string, change: Change<AttemptStatus>, update: { readonly paymentId: string; readonly now: Date }): Promise<boolean> {
    const rows = await tx
      .update(paymentAttempts)
      .set({ status: change.to, payherePaymentId: update.paymentId, updatedAt: update.now })
      .where(and(eq(paymentAttempts.id, attemptId), inArray(paymentAttempts.status, [...change.from])))
      .returning({ id: paymentAttempts.id });
    return rows.length > 0;
  }

  async insertEvent(db: DbOrTx, event: PaymentEventRecord): Promise<boolean> {
    const rows = await db
      .insert(paymentEvents)
      .values({ ...event, payloadRedacted: { ...event.payloadRedacted } })
      .onConflictDoNothing()
      .returning({ id: paymentEvents.id });
    return rows.length > 0;
  }

  async refundedCents(tx: Tx, orderId: string): Promise<number> {
    const [row] = await tx
      .select({ total: sum(refunds.amountCents) })
      .from(refunds)
      .where(and(eq(refunds.orderId, orderId), inArray(refunds.status, ["requested", "succeeded"])));
    return Number(row?.total ?? 0);
  }

  async succeededRefunds(db: DbOrTx, orderId: string): Promise<{ readonly amountCents: number; readonly at: Date }[]> {
    return db
      .select({ amountCents: refunds.amountCents, at: refunds.updatedAt })
      .from(refunds)
      .where(and(eq(refunds.orderId, orderId), eq(refunds.status, "succeeded")))
      .orderBy(asc(refunds.updatedAt));
  }

  async insertRefund(tx: Tx, refund: RefundRecord): Promise<void> {
    const { now, ...fields } = refund;
    await tx.insert(refunds).values({ ...fields, status: "requested", createdAt: now, updatedAt: now });
  }

  async finishRefund(tx: Tx, refundId: string, result: { readonly status: "succeeded" | "failed"; readonly payhereRef: string | null; readonly now: Date }): Promise<void> {
    await tx
      .update(refunds)
      .set({ status: result.status, payhereRef: result.payhereRef, updatedAt: result.now })
      .where(and(eq(refunds.id, refundId), eq(refunds.status, "requested")));
  }

  async insertBankVerification(
    tx: Tx,
    row: { readonly id: string; readonly orderId: string; readonly slipUploadId: string; readonly bankRef: string; readonly verifiedBy: string; readonly verifiedAt: Date },
  ): Promise<boolean> {
    const rows = await tx.insert(bankVerifications).values(row).onConflictDoNothing().returning({ id: bankVerifications.id });
    return rows.length > 0;
  }
}
