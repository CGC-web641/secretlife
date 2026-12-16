# ADR 0015: Remove cash on delivery

**Status:** accepted · **Date:** 2026-12-13 · **Prompt:** 09 (client decision)

## Context
Prompts 07 and 08 built cash on delivery (COD): a checkout option, a phone confirmation by staff (`confirmCod`: stage `awaiting_payment → new`), "cash collected" for shipped orders, a per-phone limit on open COD orders, the `cod_enabled` and `cod_max_open_per_phone` settings, and `orders.cod_confirmed_at/by`. Before prompt 09 (order workflow) the client asked to remove the payment method completely. Customers now pay by card (PayHere) or bank transfer.

## Decision
1. **Removed from every layer**, not just hidden: the `CashOnDeliveryHandler` strategy, the open-COD-per-phone check, `OfflinePaymentService.confirmCod` / `markCodCollected`, the `codCollected` payment transition, the admin actions and buttons, the checkout option, the success-page note and the storefront copy that promised COD. `PAYMENT_METHODS` is `["card", "bank"]`, so the strict checkout schema rejects `cod`.
2. **Database (migration 0004):** the `payment_method` enum becomes `('card', 'bank')`, and `cod_confirmed_at`, `cod_confirmed_by` and the `orders_cod_confirmation_is_cod` check are dropped.
3. **Why one migration instead of expand/contract:** `.claude/rules/database.md` asks for two releases when a column stops being used, so a running app version never reads a dropped column. Nothing has been deployed yet (the Workers image loader is still `TODO(deploy)`, ADR 0012), so no running version needs the old columns.
4. **No silent data change:** the enum conversion casts every row. If any order still says `cod` (for example demo orders on the Neon dev branch), the migration fails and changes nothing. Re-seed the dev branch, or cancel or delete those demo orders, before migrating.
5. The order workflow (prompt 09) has no COD transition, and the notification catalogue (prompt 11) has no `order.cod_confirmed` message or COD WhatsApp template.

## Consequences
- Adding COD back later means a new strategy class, a migration that adds the enum value, and new staff actions. Nothing else depends on it.
- The `cod_enabled` and `cod_max_open_per_phone` rows may still exist in a database seeded earlier. No code reads them.
- ADR 0013 and ADR 0014 still describe COD as built at the time. This ADR supersedes those parts.
