import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { Db } from "@/server/db/client";
import type { CatalogPriceSource, CheckoutPricingSource } from "./ports";
import { PricingService } from "./pricing.service";

// Public surface of the pricing module (prompt 05). Other code imports only from here.
export { fromPrice, priceOrder, PricingInputError, unitPrice, type PriceBreakdown, type PriceInputs, type UnitPrice } from "./engine";
export { PricingService } from "./pricing.service";
export type { CatalogPriceSource, CheckoutPricingRecord, CheckoutPricingSource, ProductPriceRecord } from "./ports";

export interface PricingServices {
  readonly quotes: PricingService;
}

export interface PricingModuleDeps {
  readonly db: Db;
  readonly clock: Clock;
  /** From the catalog module. */
  readonly catalog: CatalogPriceSource;
  /** From the settings module. */
  readonly settings: CheckoutPricingSource;
}

/** Wiring for the composition root. */
export function createPricingModule(deps: PricingModuleDeps): PricingServices {
  return { quotes: new PricingService(deps) };
}
