import "server-only";
import type { Db, Tx } from "@/server/db/client";

/** Unit of work. Services open transactions; repositories never do. */
export interface TransactionManager {
  run<T>(work: (tx: Tx) => Promise<T>): Promise<T>;
}

export class DrizzleTransactionManager implements TransactionManager {
  constructor(private readonly db: Db) {}

  run<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    return this.db.transaction(work);
  }
}
