import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { generateDrizzleJson, generateMigration } from "drizzle-kit/api";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import * as schema from "@/server/db/schema";

const migrationsFolder = fileURLToPath(new URL("../migrations", import.meta.url));
const Journal = z.object({ entries: z.array(z.object({ idx: z.number(), tag: z.string() })) });
const journal = Journal.parse(JSON.parse(readFileSync(`${migrationsFolder}/meta/_journal.json`, "utf8")));

describe("migrations", () => {
  let client: PGlite;

  beforeAll(() => {
    client = new PGlite();
  });

  afterAll(async () => {
    await client.close();
  });

  async function appliedCount(): Promise<number> {
    const { rows } = await client.query<{ n: number }>("select count(*)::int as n from drizzle.__drizzle_migrations");
    return rows[0]?.n ?? -1;
  }

  it("apply to an empty database", async () => {
    await migrate(drizzle({ client, schema }), { migrationsFolder });
    expect(await appliedCount()).toBe(journal.entries.length);
  });

  it("are a no-op when applied again", async () => {
    await migrate(drizzle({ client, schema }), { migrationsFolder });
    expect(await appliedCount()).toBe(journal.entries.length);
  });

  it("match the Drizzle schema: generating a migration now would produce nothing", async () => {
    const last = journal.entries.at(-1);
    if (!last) throw new Error("no migrations in the journal");
    const snapshotFile = `${migrationsFolder}/meta/${String(last.idx).padStart(4, "0")}_snapshot.json`;
    const committed = JSON.parse(readFileSync(snapshotFile, "utf8")) as Parameters<typeof generateMigration>[0];

    const current = generateDrizzleJson(schema, committed.id);

    expect(await generateMigration(committed, current)).toEqual([]);
  });
});
