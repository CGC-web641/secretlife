import { readFileSync } from "node:fs";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { settings, shipments, uploads } from "@/server/db/schema";
import { createFactories } from "@/tests/setup/factories";
import { createTestContainer } from "@/tests/setup/test-container";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";

const DAY = 24 * 60 * 60 * 1000;
let testDb: TestDb;
beforeAll(async () => { testDb = await createTestDb(); });
afterAll(async () => { await testDb.close(); });

it("migration 0011 applies the new photo rules to existing files and keeps bank slips a year", async () => {
  const c = createTestContainer(testDb.db, { now: "2026-12-10T00:00:00.000Z" });
  const f = createFactories({ db: testDb.db, random: c.ports.random, clock: c.ports.clock });
  const now = c.ports.clock.now();
  const old = new Date(now.getTime() + 90 * DAY);
  const admin = await f.makeAdmin({ role: "owner" });
  const order = await f.makeOrder({ stage: "shipped" });
  await testDb.db.insert(shipments).values({ id: c.ports.random.uuid(), orderId: order.id, courier: "Koombiyo", tracking: "KB1", shippedAt: now, shippedBy: admin.id });
  await testDb.db.insert(settings).values({ key: "retention_days_photos", value: 90, updatedAt: now });
  const owner = { ownerType: "order", ownerRef: order.id, deleteAfter: old } as const;
  const photo = await f.makeUpload({ ...owner, purpose: "photo" });
  const slip = await f.makeUpload({ ...owner, purpose: "slip" });
  const cart = await f.makeUpload({ ownerType: "cart", ownerRef: "c".repeat(22), purpose: "photo", deleteAfter: null });
  const image = await f.makeUpload({ ownerType: "admin", ownerRef: admin.id, purpose: "product_image", deleteAfter: null });

  for (const statement of readFileSync("server/db/migrations/0011_photo_retention.sql", "utf8").split("--> statement-breakpoint")) await testDb.db.execute(sql.raw(statement));

  const dateOf = async (id: string) => (await testDb.db.select().from(uploads).where(eq(uploads.id, id)))[0]?.deleteAfter;
  expect(await dateOf(photo.id)).toEqual(new Date(now.getTime() + 15 * DAY));
  expect((await dateOf(slip.id))?.getTime()).toBeGreaterThan(now.getTime() + 360 * DAY);
  expect(await dateOf(cart.id)).toBeInstanceOf(Date);
  expect(await dateOf(image.id)).toBeNull();
  expect((await testDb.db.select().from(settings).where(eq(settings.key, "retention_days_photos")))[0]?.value).toBe(15);
});
