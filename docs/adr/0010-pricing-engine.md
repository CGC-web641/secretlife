# ADR 0010: Server-side pricing engine

**Status:** accepted · **Date:** 2026-12-12

## Context
Prompt 05 makes the server the only source of prices: the product page, cards, cart drawer, checkout summary and JSON-LD must agree to the cent, and the order must store exactly what the customer was shown. Before this, the UI multiplied and discounted prices itself (`salePriceCents`, `price * qty`, a copied delivery threshold).

## Decisions
1. **A pure engine plus a thin quote service.** `server/modules/pricing/engine.ts` (`unitPrice`, `fromPrice`, `priceOrder`) has no database, clock or I/O and does all arithmetic through `Money` (integer cents). `PricingService.quote` loads current prices, filters expired discounts with the injected `Clock`, validates availability and calls the engine.
2. **One rounding rule.** A discount applies per **unit** to (size price + colour surcharge), rounding half up to the cent (`Money.applyPercentOff`); line total = unit price × qty. Discounts are 1–90 %, so a unit price never reaches zero.
3. **Business defaults, to confirm** (`TODO(client)`): free delivery compares the **subtotal only** (add-ons excluded), at or above the threshold; discounts also apply to the colour surcharge.
4. **Ports owned by the consumer.** The pricing module defines `CatalogPriceSource` (implemented by the catalog module's `DrizzleProductPriceSource`, a read-only join of `product_sizes`/`frame_sizes` and `product_colours`/`frame_colours`, as in ADR 0009 §2) and `CheckoutPricingSource` (implemented by `StoreOptionsService.checkoutPricing`). Both take a `DbOrTx`, so `quote(input, tx)` reads inside the caller's transaction: checkout (prompt 07) will price and store the order from one snapshot. The catalog module imports the engine for card and JSON-LD prices; pricing imports neither module, so there's no cycle.
5. **Engine input errors are programming errors.** Inputs come from our own rows, so a bad one throws `PricingInputError` (a `RangeError`), reported as an internal error. Unavailable products, sizes, colours and extras are customer-facing: `quote` throws `ValidationError` with field paths in the codebase's dotted form (`items.0.sizeId`, `addOnCodes.1`) so forms can show them like Zod errors.
6. **A display mirror for instant UI.** `shared/pricing-display.ts` reimplements the same arithmetic without validation (plain integers, no `Money`) for client components. It is intentionally a separate implementation: `display-parity.unit.test.ts` checks it against the engine on 500 seeded random carts. The checkout summary shows the mirror until the `getQuote` server action answers, then shows the server's numbers (the server always wins).
7. **Cards carry both "From" prices.** `ProductCardDto` has `fromPriceCents` (cheapest active size + cheapest active colour, before discount) and `fromSaleCents` (after the live discount, from `fromPrice`). Sorting by price uses the sale price. `ProductDto.priceRange` (cheapest and dearest combination after discount) feeds the JSON-LD `AggregateOffer`.
8. **Cart lines carry price inputs, not prices.** A line stores `productId`, `sizeId`, `colourId`, `sizePriceCents`, `colourSurchargeCents` and `discountPct` from the server-rendered page; totals come from the mirror. Quantity is capped at 10 in the UI, as in the engine and schema.
9. **The cart drawer reads live delivery settings.** The storefront layout loads the cached store options and passes `delivery` to `CartDrawer`; the copied constants are gone (closes ADR 0009 §12).
10. **`getQuote` is public and rate-limited (60 / min per IP)** in the action definition (`server/http/quote-action.ts`), not the service, so checkout's own call to `quote` isn't limited per visitor.

## Consequences
- Any new place that shows or charges money must call the engine (server) or the mirror (client); the parity test keeps them in step.
- The storefront layout now reads store options, so every storefront page needs them in the cache or database (as product pages already did).
- The admin orders board still totals mock orders until prompt 09 stores order totals.
