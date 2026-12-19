import "server-only";
import { sql } from "drizzle-orm";
import type { Clock } from "@/server/adapters/clock";
import type { Random } from "@/server/adapters/random";
import type { Db } from "@/server/db/client";
import { settings } from "@/server/db/schema";
import * as mockCatalog from "@/server/db/seed/data/catalog";
import { seedCatalog } from "./catalog";
import { seedSampleOrders } from "./orders";
import { seedDemoCustomers, seedStaff } from "./people";
import type { SeedContext, SeedOptions, SeedSummary } from "./types";

export type { SeedOptions, SeedSummary } from "./types";
export { DEMO_PASSWORD } from "./people";

/** Default business settings. Values a later admin edit changed are left alone (insert only). */
const DEFAULT_SETTINGS: Readonly<Record<string, unknown>> = {
  bank_transfer_enabled: true,
  free_delivery_threshold_cents: 1_200_000,
  delivery_fee_cents: 40_000,
  retention_days_photos: 15,
  couriers: ["Koombiyo", "Domex", "Pronto", "Prompt Xpress", "Sri Lanka Post"],
  // TODO(client): each courier's tracking page, e.g. { "Domex": "https://…?waybill={tracking}" }.
  courier_tracking_urls: {},
  free_revisions: 2,
  // Notifications (prompt 11). TODO(client): the shop's support inbox, WhatsApp number and Google review link.
  support_email: "hello@secretlife.lk",
  whatsapp_number: "+94770000000",
  google_review_url: "", // "" = review requests off until the owner adds the link
  quiet_hours_enabled: true,
  // TODO(client): is the business VAT-registered? Default: not registered, prices are final.
  vat_registered: false,
  vat_number: null,
};

async function seedSettings(ctx: SeedContext): Promise<void> {
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    // A JS null would become SQL NULL; the column holds JSON, so store JSON null instead.
    const json = value === null ? sql`'null'::jsonb` : value;
    await ctx.tx.insert(settings).values({ key, value: json, updatedAt: ctx.clock.now(), updatedBy: "seed" }).onConflictDoNothing({ target: settings.key });
  }
}

export class SeedRefusedError extends Error {
  constructor() {
    super("The seed never runs in production.");
    this.name = "SeedRefusedError";
  }
}

/**
 * Fills a development, test or staging database with the mock catalogue, default settings,
 * invited staff, two demo customers and six sample orders. One transaction; idempotent.
 * Throws SeedRefusedError in production before touching the database.
 */
export async function runSeed(db: Db, deps: { readonly clock: Clock; readonly random: Random }, options: SeedOptions): Promise<SeedSummary> {
  if (options.appEnv === "production") throw new SeedRefusedError();
  return db.transaction(async (tx) => {
    const ctx: SeedContext = { tx, ...deps };
    const refs = await seedCatalog(ctx, options.publicDir);
    await seedSettings(ctx);
    const { ownerId } = await seedStaff(ctx, options);
    const customers = await seedDemoCustomers(ctx, options);
    const orders = await seedSampleOrders(ctx, { refs, customers, ownerStaffId: ownerId });
    return {
      categories: mockCatalog.categories.length,
      products: mockCatalog.products.length,
      sizes: mockCatalog.frameSizes.length,
      colours: mockCatalog.frameColours.length,
      addOns: mockCatalog.addOns.length,
      admins: 2,
      customers: customers.length,
      orders,
    };
  });
}
