# ADR 0018: Notifications: message catalogue, outbox delivery and owner controls

**Status:** accepted · **Date:** 2026-12-14 · **Prompt:** 11

## Context
Every state change already queues an outbox row inside its transaction (prompts 03–10). Prompt 11 delivers them: customer emails (order received, payment, proof, shipping, cancellation, review request), studio notices, staff account emails and owner alerts. Messages must survive provider outages, never go twice, never carry a working secret at rest, and respect the customer's evening. The owner needs to see what was sent and retry what gave up.

## Decision
1. **One `MessageDefinition` per outbox type** (`catalog/customer-messages.ts`, `catalog/other-messages.ts`), registered in `MessageCatalog`. A definition has a strict payload schema, a loader (fresh data at send time, not a copy in the payload), a recipient resolver, a renderer, optional copies (e.g. the studio's "paid" notice) and the payload fields to redact. A new message is a new definition, not a branch in the processor (open/closed).
2. **Plain TypeScript templates, no template engine.** `renderEmail(subject, blocks)` builds a 600 px branded HTML email and a plain-text twin from a few block kinds (heading, paragraph, button, rows, list, note). Every value is HTML-escaped. Subjects lose control characters (no header injection) and are cut at 70 characters. Links must be https (http only for localhost). No images, so nothing tracks opens. Snapshots cover every template.
3. **Delivery** (`OutboxProcessor.process`): claim due rows with `FOR UPDATE SKIP LOCKED` and set `processing` with a 5-minute lease, so two runs never send the same row and a crashed run's rows come back. Failures back off 1 m, 5 m, 30 m, 2 h, 12 h; the 6th failure is `dead`. A dead message raises `alert.outbox_dead` once per row, except for `alert.*` and `security.*` themselves (no alert loops). An unknown type or an invalid payload is dead at once. Each send carries the idempotency key `outbox:<id>:<n>`, so a crash after a partial send doesn't duplicate at the provider. Job types (`payment.retrieval_check`, `customer.deleted`) are left for the job runner.
4. **Secrets.** Links with tokens (proof, staff invite, password reset) and a changed-from email address travel encrypted (`SecretBox`, context `outboxTokenContext(type, id)`) and are replaced by `"[redacted]"` once sent. The owner's log shows type, status, attempts, order number and the error class only; never the payload or a recipient. Logs carry no personal data.
5. **Quiet hours** (22:00–07:00 Colombo, owner setting, on by default) postpone customer messages to 07:00 without counting an attempt. Payment messages, order received and account-security notices are urgent and always go at once. Staff and alert messages ignore quiet hours.
6. **Routing.** Customer messages go to the order's contact email (or the account email). Studio notices go to the `support_email` setting, which is also the Reply-To on every message. Alerts go to `ADMIN_ALERT_EMAIL`; without it (development) alerts are skipped. Staff account emails go to the staff member. A deleted customer or disabled staff member gets nothing.
7. **Cross-module data through ports.** Notifications reads orders, customers, staff, proof notes and settings through small `forNotifications` providers; it never touches their tables.
8. **Delivery trigger.** Actions marked `notifies: true` and the PayHere notify route run the processor for up to 5 messages in `after()` with a system actor. This is best-effort; the scheduled job (prompt 12) is the durable path.
9. **Owner controls.** `/admin/messages` lists messages (keyset-paged on `(created_at, id)` so rows queued in the same transaction aren't skipped) and retries dead ones (audited). `/admin/settings/notifications` edits the support inbox, WhatsApp number, Google review link, quiet hours and free revisions (audited with keys, not values). `settings.value` is NOT NULL, so a cleared review link is stored as `""` (off).
10. **The composition root was split** (`container-types.ts`, `container-wiring.ts`) to stay under 300 lines, and gained `createSystemContainer(job)` for background delivery.

## Consequences
- Adding a channel (SMS, WhatsApp API) means a `Channel` port beside email; definitions already separate recipients from rendering.
- `SKIP LOCKED` can't be exercised concurrently on single-connection PGlite. The lease and overlap tests cover the behaviour; a real Postgres run would cover the lock itself.
- Until the job runner exists, a message whose `after()` flush is lost waits for the next action that flushes.
- The cancellation email leaves out the staff-entered reason (it may be internal). `TODO(client)`: confirm.
