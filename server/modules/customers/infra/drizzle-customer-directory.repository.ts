import "server-only";
import { and, desc, eq, ilike, inArray, lt, or, type SQL } from "drizzle-orm";
import type { DbOrTx, Tx } from "@/server/db/client";
import { customers } from "@/server/db/schema";
import type { CustomerId } from "@/server/domain/ids";
import type { CustomerDirectory, CustomerDirectoryCursor, CustomerRecord, CustomerStatus } from "../ports";
import { toCustomerRecord } from "./drizzle-customer.repository";

/** LIKE wildcards in the search text are matched literally. */
const escapeLike = (text: string): string => text.replaceAll("\\", "\\\\").replaceAll("%", "\\%").replaceAll("_", "\\_");

function conditions(filter: Parameters<CustomerDirectory["search"]>[1]): SQL[] {
  const pattern = filter.q ? `%${escapeLike(filter.q)}%` : null;
  const { cursor } = filter;
  const where: (SQL | undefined)[] = [
    pattern ? or(ilike(customers.fullName, pattern), ilike(customers.email, pattern)) : undefined,
    filter.status ? eq(customers.status, filter.status) : undefined,
    cursor ? keysetAfter(cursor) : undefined,
  ];
  return where.filter((c): c is SQL => c !== undefined);
}

const keysetAfter = (cursor: CustomerDirectoryCursor): SQL | undefined =>
  or(lt(customers.createdAt, cursor.createdAt), and(eq(customers.createdAt, cursor.createdAt), lt(customers.id, cursor.id)));

/** The owner's customer list, newest first on `customers_created_at_idx`. */
export class DrizzleCustomerDirectory implements CustomerDirectory {
  async search(db: DbOrTx, filter: Parameters<CustomerDirectory["search"]>[1]): Promise<CustomerRecord[]> {
    const rows = await db
      .select()
      .from(customers)
      .where(and(...conditions(filter)))
      .orderBy(desc(customers.createdAt), desc(customers.id))
      .limit(filter.limit);
    return rows.map(toCustomerRecord);
  }

  async setStatus(tx: Tx, id: CustomerId, change: { readonly status: "active" | "disabled"; readonly banReason: string | null }, now: Date): Promise<boolean> {
    const live: CustomerStatus[] = ["active", "disabled"];
    const rows = await tx
      .update(customers)
      .set({ status: change.status, banReason: change.status === "disabled" ? change.banReason : null, updatedAt: now })
      .where(and(eq(customers.id, id), inArray(customers.status, live)))
      .returning({ id: customers.id });
    return rows.length > 0;
  }
}
