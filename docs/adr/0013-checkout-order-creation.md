# ADR 0013: Checkout and order creation

**Status:** accepted · **Date:** 2026-12-13 · **Prompt:** 07 (with the customer-accounts amendment from 03B)

## Context
Prompt 07 was written for guest checkout with a public order token. The client then required customer accounts (prompt 03B, CLAUDE.md): every order belongs to a verified customer, and order pages are scoped by the session. The orders tables belong to the orders module, the product tables to catalog, the settings table to settings and the uploads table to uploads. Checkout must create an order across all of them in one transaction without touching another module's tables.

## Decision
1. **A `checkout` module owns the use cases** (`CreateOrderService`, `CartValidationService`, `OrderStatusService`) and declares the ports it needs (`server/modules/checkout/ports.ts`). Each owning module implements one: orders `forCheckout` (`DrizzleCheckoutOrderStore`), catalog `forCheckout` (snapshots), settings `forCheckout` (payment flags and bank details), uploads `lifecycle.attachToOrder`, pricing `quotes`, customers `account`/`addresses`/`guard`. The composition root wires them. Checkout imports none of those modules, so there is no cycle.
2. **Payment methods are strategies** (`CardPaymentHandler`, `CashOnDeliveryHandler`, `BankTransferHandler`) in a `PaymentMethodRegistry`: each decides whether it is enabled, when the order expires (card 24 h, bank 72 h, COD never) and what the browser does next. The card handler delegates to a `CardPaymentStarter` port. Until prompt 08 it is a stub (`PendingCardPaymentStarter`) that sends the customer to their order page and never marks anything paid.
3. **No public token.** `createOrder` returns `{ orderNumber, method, next }`. The success page, the status route and `getOrderForCustomer` look the order up by number **and** the session's customer id, so another customer's number is a 404.
4. **Idempotency:** the key is looked up before any side effect. The unique index on `orders.idempotency_key` decides a race: the losing transaction rolls back and returns the winner's order. A replay rebuilds `next` without side effects (`resume`). A key used by another customer is a 409.
5. **Totals:** the engine's subtotal already contains discounts. The order stores the **pre-discount** subtotal and the discount so the database check `total = subtotal + add-ons + shipping − discount` holds and the receipt can show the discount.
6. **Validation layers:** the shared strict schema (shape, phone normalised to E.164, district, needed-by window from Colombo's today) runs in the browser, the action and the service. Product rules that need data (photo count per slot, text fields) run in the service (`domain/line-rules.ts`). The schema parses idempotently (optional text accepts `null`) because the action and the service both parse.
7. **Photos:** `attachToOrder` now also requires purpose `photo` (a bank slip can't be used as a frame photo). The cart id comes from the signed `__Host-sl_cart` cookie; the action clears that cookie after the order is placed.

## Consequences
- Adding a payment method means a new handler class and a settings flag.
- Prompt 08 replaces the stub in `server/container.ts` with the payments module's starter; nothing in checkout changes.
- "Save to my account" runs after the commit and never fails the order (a full address book is logged as a warning).
- Order item ordering relies on `created_at` being a millisecond apart per line (readers sort by `created_at, id`).
