# ADR 0016: Staff order workflow

**Status:** accepted · **Date:** 2026-12-13 · **Prompt:** 09

## Context
Prompt 09 turns the mock orders board into the studio's real workflow: stage changes, a production checklist, shipping, cancelling, internal notes, a CSV export and photo downloads, with an overview page that counts real orders. Designers and the owner use it at the same time, so two people can act on one order at once. Designers see customer photos and addresses to do their job, but the personal-data rules (`.claude/rules/compliance-sri-lanka.md`) ask for minimisation.

## Decision
1. **One transition table.** `server/modules/orders/domain/order-state-machine.ts` lists every allowed `from → to`, who may do it (owner, designer, customer, system) and any guard (a note for "changes requested", a complete checklist for shipping). `allowedNextStages` (what the UI shows) and `assertTransition` (what the services enforce) both read it, so the buttons can't drift from the rules. Each transition names the flow that performs it (`via`). `awaiting_payment → new` happens only in payments and is never offered on the board. `designing → proof_sent` is the proofs module's "send proof" (prompt 10). The proof decisions can come from the customer (prompt 10) or be recorded by staff here. The unit test checks the table against an independent 7 × 7 × 5 matrix.
2. **Optimistic concurrency, no locks.** Every stage change is `UPDATE orders SET stage = :to WHERE id = :id AND stage = :from RETURNING`. No row back means someone else moved the order first: 409 "Order was updated by someone else, refresh", and the board shows a refresh prompt. The audit row, order event and outbox message are written in the same transaction (`OrderTransitions`).
3. **Separate services** (SRP): `OrderQueryService` (list, get, overview), `OrderWorkflowService` (stage changes, checklist, cancel, notes), `ShippingService` (ship) and `OrderExportService` (CSV, photo links). They share narrow ports (`StaffOrderReader`, `StaffOrderWriter`) implemented by two Drizzle classes. Media, retention, settings and the staff guard are ports that uploads, settings and auth satisfy, wired in `server/container.ts`.
4. **Who sees personal data.** The owner always does. A designer sees the customer's name, email, phone and full address while the order is in a studio stage (`new` to `production`) and for 30 days after shipping (for courier questions). For unpaid, cancelled and older shipped orders, a designer sees "Nethmi P.", "•••• 67", the city and district, and "Hidden" for email and address. This is our reading of data minimisation, not a rule the prompt spelled out: `TODO(client)` to confirm the 30-day window.
5. **Retention hooks.** Shipping marks the order's uploads for deletion after `retention_days_photos` (default 90; 15 since ADR 0027, and bank slips are kept for a year). Cancelling marks them for deletion after 7 days. The deletion itself is the jobs module's work (prompt 12).
6. **No zip on the server.** "Download all" returns signed 10-minute links in item and slot order, and the browser downloads them one by one. Building a zip in a Worker would hold every photo in memory (128 MB limit) and needs a new dependency.
7. **CSV export** has order-level columns only (no photo links, no personalisation text). Cells starting with `= + - @`, tab or CR get a `'` prefix, then RFC 4180 quoting. It's owner only and audited with the date range and row count, not the contents.
8. **Order numbers stay the customer-facing key; staff actions use order ids.** The board already has the id from the list, and ids can't be guessed from the printed number.

## Consequences
- A new stage or role means a change to the transition table and its test matrix. Nothing else branches on stage.
- Prompt 10 plugs in "Send proof" through the board's optional `sendProof` slot and the `proof_sent` transition. The customer's proof decisions reuse `OrderTransitions` with the customer actor.
- Couriers come from the `couriers` setting (seeded with Koombiyo, Domex, Pronto, Prompt Xpress and Sri Lanka Post). The settings UI for editing them is still to come.
- The overview's revenue, weekly sales, latest uploads and "sold" figures are still mock data until the reports module.
