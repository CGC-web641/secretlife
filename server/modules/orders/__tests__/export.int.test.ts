import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ValidationError } from "@/server/lib/errors";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { createOrdersHarness, type OrdersHarness } from "./orders-harness";

let testDb: TestDb;
let h: OrdersHarness;

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  h = await createOrdersHarness(testDb.db);
});

const exportCsv = (from = "2026-12-01", to = "2026-12-31") => h.c.orders.export.exportCsv(h.owner, { from, to });
const lines = (csv: string) => csv.split("\r\n").filter((l) => l !== "");

describe("exportCsv", () => {
  it("starts with the header and has one row per order in the range", async () => {
    const order = await h.order();
    const result = await exportCsv();
    expect(result).toMatchObject({ fileName: "secretlife-orders-2026-12-01-to-2026-12-31.csv", rows: 1 });
    const [header, row] = lines(result.csv);
    expect(header).toBe("number,placed_at,stage,payment_method,payment_status,subtotal_lkr,addons_lkr,shipping_lkr,discount_lkr,total_lkr,customer_name,email,phone,city,district,occasion,needed_by,items,shipped_at");
    expect(row?.startsWith(`${order.number},2026-12-10T04:30:00.000Z,new,card,paid,`)).toBe(true);
  });

  it("uses Colombo days for the range, both ends included", async () => {
    h.c.ports.clock.set(new Date("2026-11-30T18:29:00.000Z")); // 23:59 on 30 Nov in Colombo
    await h.order();
    h.c.ports.clock.set(new Date("2026-11-30T18:31:00.000Z")); // 00:01 on 1 Dec
    const inside = await h.order();
    h.c.ports.clock.set(new Date("2026-12-31T18:29:00.000Z")); // 23:59 on 31 Dec
    const last = await h.order();
    const csv = (await exportCsv()).csv;
    expect(lines(csv).slice(1).map((l) => l.split(",")[0])).toEqual([inside.number, last.number]);
  });

  it("quotes commas, quotes and newlines", async () => {
    await h.order({ contactName: 'Kamal "KP" Perera, Jr.', occasion: "Line one\nline two" });
    const csv = (await exportCsv()).csv;
    expect(csv).toContain('"Kamal ""KP"" Perera, Jr."');
    expect(csv).toContain('"Line one\nline two"');
  });

  it("neutralises cells that would run as spreadsheet formulas", async () => {
    await h.order({ contactName: "=HYPERLINK(\"http://x\")", city: "+Kandy", occasion: "@SUM(A1)" });
    await h.order({ contactName: "-2+3" });
    const csv = (await exportCsv()).csv;
    expect(csv).toContain(`"'=HYPERLINK(""http://x"")"`);
    expect(csv).toContain("'+Kandy");
    expect(csv).toContain("'@SUM(A1)");
    expect(csv).toContain("'-2+3");
    expect(csv).not.toMatch(/(^|,)[=+@]/m);
  });

  it("leaves photo links and personalisation out", async () => {
    const order = await h.order();
    await h.photos(order, 2);
    const csv = (await exportCsv()).csv;
    expect(csv).not.toMatch(/memory:\/\/|https?:\/\//);
  });

  it("is audited with the range and row count only", async () => {
    await h.order();
    await exportCsv();
    const [entry] = await h.audit("orders.exported");
    expect(entry?.details).toEqual({ from: "2026-12-01", to: "2026-12-31", rows: 1 });
  });

  it("refuses a range that ends before it starts", async () => {
    await expect(exportCsv("2026-12-10", "2026-12-01")).rejects.toThrow(ValidationError);
  });
});
