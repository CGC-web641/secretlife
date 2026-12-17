# ADR 0020: Dashboard read model, result cache, settings registry and the end of mock data

**Status:** accepted · **Date:** 2026-12-16 · **Prompt:** 13

## Context
Prompt 13 replaces the mock admin overview with real figures, adds an owner-only audit log viewer, one Settings area and Admin → Customers, and removes the last mock data. The dashboard must stay fast (each query under 50 ms on 5 000 orders), never show money to designers, and stay fresh after order and payment changes without querying the database on every page view.

## Decision
1. **Dashboard is its own read-only module** (`server/modules/dashboard`). `DashboardService.overview(rc, input)` is the only public method; the SQL lives in `infra/sales.queries.ts` and `infra/operations.queries.ts` behind the `DashboardQueries` port. It reads other modules' tables directly: this is a reporting read model and never writes. Splitting it per owning module would turn one page into a dozen cross-module calls and N+1 queries. Writes still go only through the owning services.
2. **Revenue** counts orders with `payment_status IN ('paid', 'partially_refunded')`, by the Colombo day the order was **placed**, minus succeeded refunds on those orders. Fully refunded orders drop out. Colombo days are computed in SQL as `created_at + 330 minutes` (Sri Lanka has no daylight saving), so date bucketing needs no timezone database. The previous-period comparison uses the same number of days immediately before.
3. **Designers get `null` for every financial field.** The service decides this, not the page. The UI hides a card when its field is null, and a test checks the designer view has no money in it.
4. **Result cache port.** `ResultCache.remember(policy, compute)` (`server/adapters/cache`) wraps Next's `unstable_cache` in production and is a pass-through in tests. The dashboard key is `["dashboard","v1",role,range,from,to]`, 60 s TTL, tag `dashboard`. The role is in the key so an owner's figures are never served to a designer.
5. **Invalidation is declared on actions.** `ActionDefinition.invalidates` lists tags that `runAction` purges after a successful action. Order and payment actions declare `INVALIDATES_DASHBOARD`, and the PayHere notify route purges it after a verified notify. Cron jobs don't purge: they run in a context without Next's cache, and the 60 s TTL bounds the staleness.
6. **Settings registry.** Every editable key has one Zod schema in `shared/schemas/settings.ts` (client-safe, used by the forms too) and a default in `setting-registry.ts`. `StoreSettingsService.updateSection` validates that each key belongs to the section, writes only changed keys in one transaction, and audits each change as `settings.updated` with before/after values. The bank account number is masked in the audit and in the read views, and is unmasked only in the owner's edit view. The prompt-11 notification settings page and service are gone; their keys live in the Store and Notifications sections. COD keys are not offered (ADR 0015). The admin alert email stays an environment value (`ADMIN_ALERT_EMAIL`), shown only as configured or not.
7. **Unpaid expiry hours** became settings (`unpaid_expiry_hours_card` 1–72, `unpaid_expiry_hours_bank` 12–168, defaults 24 and 72). They apply to orders placed after the change.
8. **Audit viewer** is a separate module (`server/modules/audit`) with an `AuditReader` port. Paging is keyset on `(occurred_at, id)`. The CSV export is capped at 92 days and 10 000 rows, escapes formula prefixes (`server/lib/csv.ts`, moved from the orders module so both can use it) and audits itself.
9. **Admin → Customers** extends the customers module with `AdminCustomerService`. Deletion and export reuse the self-service code (`customer-data.ts`), so both paths keep the same retention and anonymisation rules. Disabling an account revokes its sessions.
10. **Mock data removed.** `shared/mock-data/*` moved to `server/db/seed/data/`, where the dev seed is its only user. `shared/__tests__/no-mock-data.unit.test.ts` fails if anything imports `shared/mock-data` again.
11. **Indexes** (migration 0009): `orders (created_at)` and `customers (created_at, id)`. `overview.perf.int.test.ts` seeds 5 000 orders, times each query and checks the plans.

## Consequences
- Adding a dashboard figure means one query function plus one DTO field. Adding a setting means one schema plus one default.
- Figures can lag by up to 60 s after a cron job (for example, orders expiring). That is acceptable for an overview.
- The dashboard module reads tables owned by other modules. If those change shape, its queries change too. The perf and int tests catch that.
- `unstable_cache` is Next-specific; the port keeps that in one adapter.
