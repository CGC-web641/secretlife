# ADR 0006: Data model choices for customer accounts, terms and consent

**Status:** accepted · **Date:** 2026-12-10

## Context
Prompt 02 defines the full data model. Since it was written, customer accounts became mandatory (prompt 03B, `CLAUDE.md`), and the compliance rules ask for a terms record and a consent history. Several choices weren't spelled out in one place, so they're recorded here.

## Decisions
1. **Order numbers are the one database default.** `orders.number` defaults to `'SL' || nextval('order_number_seq')` and the sequence starts at 2052. A sequence is the only way to get gap-tolerant, collision-free numbers under concurrent checkouts without a lock. Every other id and timestamp still comes from the app (ADR 0003).
2. **Terms are recorded on both the customer and the order.** `customers` keeps the terms and privacy versions accepted at sign-up. `orders` keeps `terms_version`, `terms_accepted_at` and the exact `terms_text` shown at checkout. The order record is the contract evidence under the Electronic Transactions Act. The versions and wording live in `shared/legal/terms-versions.ts`.
3. **Consent has current-state columns plus a history table.** `customers.marketing_consent_version` / `marketing_consent_at` answer "may we email them now?" cheaply. `consents` keeps every grant and withdrawal for PDPA evidence. Gallery consent, including the separate parental consent for photos of children, is per order: `order_id` is required for those purposes, and partial unique indexes allow one active consent per purpose and scope.
4. **Orders always belong to a customer.** `orders.customer_id` is `NOT NULL` with `ON DELETE RESTRICT`. Account deletion anonymises the customer row instead of deleting it, so accounting records survive (7-year retention, `TODO(client)`).
5. **The order keeps a contact and address snapshot.** Later edits to the customer's profile or saved addresses don't rewrite what was shipped.
6. **`payment_events` has no foreign key to `orders`.** Every PayHere notification is recorded, including forged or unknown ones, before any lookup. Replays are deduplicated by a partial unique index on (`payhere_payment_id`, `status_code`).
7. **Money and staff actions never cascade.** Payments, refunds, bank verifications, shipments and production checks `RESTRICT` deletion of their order or staff user. Staff are disabled, not deleted.
8. **`order_events` is append-only** via a trigger (migration `0003`), like `audit_log`. `DELETE` is still allowed so that an order's timeline can be removed together with the order where retention allows it.
9. **Districts are an enum** (`lk_district`, 25 values from `shared/districts.ts`). The list is fixed by law, and the shared list feeds both the schema and the address forms.
10. **The audit log records the user agent**, capped at 512 characters, from the request container.

## Consequences
- Erasing a customer means anonymising rows, never `DELETE` on `customers`. The privacy module must implement that.
- Adding a consent purpose or district needs a migration.
- A rolled-back checkout leaves a gap in order numbers, which is acceptable.
