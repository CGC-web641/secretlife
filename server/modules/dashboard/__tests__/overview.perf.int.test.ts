import { sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { orders } from "@/server/db/schema";
import { DrizzleDashboardQueries } from "@/server/modules/dashboard/infra/drizzle-dashboard.queries";
import { resolvePeriod } from "@/server/modules/dashboard/domain/period";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { createDashboardHarness, NOW, type DashboardHarness } from "./dashboard-harness";

// Prompt 13: every dashboard query stays fast on 5,000 orders. PGlite (WASM) is slower than Neon,
// so 50 ms here is a generous ceiling; the EXPLAIN check proves the studio query uses its index.

const ORDERS = 5000;
const LIMIT_MS = 50;

let testDb: TestDb;
let h: DashboardHarness;
const queries = new DrizzleDashboardQueries();

/** 5,000 orders over the past year, spread across stages, methods and payment states, one item each. */
async function seedOrders(): Promise<void> {
  const customer = await h.f.makeCustomer();
  const { product } = await h.f.makeProduct();
  await testDb.db.execute(sql`
    insert into orders (id, customer_id, idempotency_key, payment_method, payment_status, stage, subtotal_cents, addons_cents, shipping_cents,
      total_cents, contact_name, contact_email, phone, address, city, district, proof_channel, terms_version, terms_accepted_at, terms_text,
      cancelled_reason, needed_by, created_at, updated_at)
    select gen_random_uuid(), ${customer.id}, gen_random_uuid(),
      (array['card','bank'])[1 + n % 2]::payment_method,
      (array['paid','paid','paid','pending','partially_refunded','expired','refunded'])[1 + n % 7]::payment_status,
      (array['new','designing','proof_sent','production','shipped','shipped','shipped','shipped','cancelled','awaiting_payment'])[1 + n % 10]::order_stage,
      500000, 0, 40000, 540000, 'Perf Customer', ${customer.email}, '+94771234567', '1 Test Road', 'Colombo', 'Colombo', 'whatsapp',
      '2026-12-01', ${new Date(NOW)}, 'Terms', 'Perf test',
      case when n % 3 = 0 then null else (date '2026-01-01' + (n % 400)) end,
      ${new Date(NOW)}::timestamptz - (n * interval '105 minutes'), ${new Date(NOW)}
    from generate_series(1, ${ORDERS}) as n`);
  await testDb.db.execute(sql`
    insert into order_items (id, order_id, product_id, product_name, product_slug, kind, size_label, size_dims, unit_price_cents, qty, created_at)
    select gen_random_uuid(), o.id, ${product.id}, ${product.name}, ${product.slug}, 'personalised', 'A4', '8 × 12 in', 500000, 1, o.created_at
    from orders o`);
  await testDb.db.execute(sql`analyze`);
}

beforeAll(async () => {
  testDb = await createTestDb();
  h = await createDashboardHarness(testDb.db);
  await seedOrders();
}, 120_000);
afterAll(async () => {
  await testDb.close();
});

const PlanRows = z.object({ rows: z.array(z.record(z.string(), z.unknown())) });

/** The query plan as text. */
async function explain(query: SQL): Promise<string> {
  const { rows } = PlanRows.parse(await testDb.db.execute(sql`explain ${query}`));
  return rows.map((row) => Object.values(row).join(" ")).join("\n");
}

async function timed(run: () => Promise<unknown>): Promise<number> {
  await run(); // warm-up: PGlite compiles the plan on first use
  const runs: number[] = [];
  for (let i = 0; i < 3; i++) {
    const start = performance.now();
    await run();
    runs.push(performance.now() - start);
  }
  return Math.min(...runs);
}

describe("dashboard query performance (5,000 orders)", () => {
  const period = resolvePeriod({ range: "30d" }, new Date(NOW));
  const db = () => testDb.db;
  const cases: [string, () => Promise<unknown>][] = [
    ["salesTotals", () => queries.salesTotals(db(), period.current)],
    ["dailySales", () => queries.dailySales(db(), period.current)],
    ["topProducts", () => queries.topProducts(db(), period.current, 5)],
    ["paymentMix", () => queries.paymentMix(db(), period.current)],
    ["conversion", () => queries.conversion(db(), period.current)],
    ["customerCounts", () => queries.customerCounts(db(), period.current)],
    ["stageCounts", () => queries.stageCounts(db())],
    ["shippedCount", () => queries.shippedCount(db(), period.current)],
    ["deadlines", () => queries.deadlines(db(), "2026-12-30", 20)],
    ["latestUploads", () => queries.latestUploads(db(), 12)],
  ];

  it("has the seeded orders", async () => {
    expect(await testDb.db.$count(orders)).toBe(ORDERS);
  });

  it.each(cases)("%s runs in under 50 ms", async (_name, run) => {
    expect(await timed(run)).toBeLessThan(LIMIT_MS);
  });

  it("finds studio deadlines through the stage/needed_by index, not a scan of orders", async () => {
    const text = await explain(sql`
      select id from orders
      where stage in ('new','designing','proof_sent','production') and needed_by is not null and needed_by <= '2026-01-20'
      order by needed_by limit 20`);
    expect(text).toContain("orders_stage_needed_by_idx");
    expect(text).not.toMatch(/Seq Scan on orders/);
  });

  it("finds a period's orders through the created_at index", async () => {
    const text = await explain(sql`select count(*) from orders where created_at >= ${period.current.from} and created_at < ${period.current.to}`);
    expect(text).toContain("orders_created_at_idx");
  });
});
