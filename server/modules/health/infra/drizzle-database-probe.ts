import "server-only";
import { sql } from "drizzle-orm";
import type { Db } from "@/server/db/client";
import type { DatabaseProbe } from "../ports";

export class DrizzleDatabaseProbe implements DatabaseProbe {
  constructor(private readonly db: Db) {}

  async ping(): Promise<void> {
    await this.db.execute(sql`select 1`);
  }
}
