import "server-only";
import { index, pgEnum, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { adminUsers } from "./auth";
import { id, timestamptz } from "./columns";
import { orders } from "./orders";

// Production checklist and shipping. Split from orders.ts to keep each schema file small.

export const productionStepEnum = pgEnum("production_step", ["printed", "framed", "quality_checked", "packed"]);

export const productionChecks = pgTable(
  "production_checks",
  {
    id: id(),
    orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
    step: productionStepEnum("step").notNull(),
    doneBy: uuid("done_by").notNull().references(() => adminUsers.id, { onDelete: "restrict" }),
    doneAt: timestamptz("done_at").notNull(),
  },
  (t) => [uniqueIndex("production_checks_order_step_uq").on(t.orderId, t.step)],
);

export const shipments = pgTable(
  "shipments",
  {
    id: id(),
    orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
    courier: text("courier").notNull(),
    tracking: text("tracking").notNull(),
    shippedAt: timestamptz("shipped_at").notNull(),
    shippedBy: uuid("shipped_by").notNull().references(() => adminUsers.id, { onDelete: "restrict" }),
  },
  (t) => [
    uniqueIndex("shipments_order_uq").on(t.orderId),
    // Review requests and address retention look orders up by shipping date (prompt 12).
    index("shipments_shipped_at_idx").on(t.shippedAt),
  ],
);
