# Progress: foundation gaps (prompt 01 follow-up)

**Date:** 2026-12-10 · **Branch:** `fix/foundation-gaps` → `dev` · **Scope:** the prompt 01 items found missing when prompts 01 and 02 were validated against `dev`. No schema work; that is prompt 02.

## Fixed

| Item | What changed | Where |
|---|---|---|
| **JSON-LD injection (security)** | The store layout and the product page put raw `JSON.stringify` into `dangerouslySetInnerHTML`, so a `</script>` in product data could end the element and run script. All three blocks now render through `<JsonLd>`, which escapes `<`, `>`, `&`, U+2028 and U+2029. | `lib/json-ld.ts`, `components/ui/JsonLd.tsx` |
| `react/no-danger` | Error for every `.tsx` file, off only for `components/ui/JsonLd.tsx` (the helper CLAUDE.md allows). A file-scoped config entry, not an inline suppression. | `eslint.config.mjs` |
| `applyPercentOff` | `Money.applyPercentOff(percent)`: whole percent 0–100, integer arithmetic, rounds half up (4990 cents less 15% = 4242). | `server/domain/money.ts` |
| `server-only` scan | A unit test fails if any non-test `.ts` file under `server/` doesn't start with `import "server-only";`. | `server/__tests__/server-only.unit.test.ts` |
| Harness test | Every committed migration is applied; `reset()` empties all tables, including `audit_log`; the append-only trigger still works after a reset; two test databases don't share state. | `tests/setup/__tests__/harness.int.test.ts` |
| `ADMIN_ALERT_EMAIL` | Optional and validated as an email in development; required in staging and production (security alerts, PDPA breach handling). | `server/config/env.ts`, `.env.example`, `wrangler.jsonc` note |
| Mock data in `shared/` | Records and types moved to `shared/mock-data/{catalog,orders}.ts` so prompt 02's seed and the UI share one source. The UI helpers stayed in the features, which re-export the data, so no UI import changed. `shared/` is now a declared frontend layer and a lint-enforced leaf. | ADR 0004 amendment |

## Deviations from prompt 01
- **JSON-LD lives in `lib/json-ld.ts`, not `server/lib/json-ld.ts`.** Its only callers are pages, and the component that renders it sits in `components/ui/`, which may not import `server/`. The function is pure and holds no secrets. The architecture doc is updated.
- **`applyPercentOff` is a `Money` method**, not a free function in `server/lib/money.ts`, following ADR 0002 (money is a value object).
- **Test locations:** the server-only scan is `server/__tests__/server-only.unit.test.ts` (the Vitest `unit` project covers `server/**`). The JSON-LD tests are `lib/__tests__/json-ld.unit.test.ts` plus `tests/ui/json-ld.ui.test.tsx`. Vitest now also runs `lib/**/*.unit.test.ts` and `tests/setup/**/*.int.test.ts`.
- **Coverage:** `lib/**` is now measured; `shared/mock-data/**` is excluded as fixture data.

## Verification
- `npm run check`: typecheck, lint, madge and tests pass. 244 passed, 5 skipped (the real-R2 contract tests, as before). Coverage: 98.7% lines, 92.9% branches.
- New guards were checked against planted violations: a server file without `server-only` and a `dangerouslySetInnerHTML` outside `JsonLd`. Each fails as expected. The `</script>` test fails when escaping is removed.
- `next build` passes. In the prerendered product page, the three JSON-LD blocks (Product, BreadcrumbList, Store) parse as JSON.
- `npm run test:e2e`: all 14 visual baselines match, unchanged.

## Open points
- **Missing guideline documents.** CLAUDE.md's sources of truth `docs/APP_SECURITY_GUIDELINES.md`, `docs/PAYHERE_SECURE_CHECKOUT.md` and `docs/SEO_GUIDELINES.md` aren't in the repo. Prompt 02 reads the security guide (§6, §11) and the payment guide (§4). The JSON-LD escaping here follows prompt 01's test list, since the security guide's §8 wasn't available.
- **UI sale price rounding.** `features/catalog` `salePrice()` still uses float maths on mock rupee prices. Leave it: it goes away when the storefront reads server prices, which will use `Money.applyPercentOff`.
- **Still deferred** (unchanged from `docs/progress/01.md`): `worker/index.ts`, CI workflows, wrangler env blocks and cron triggers, Prettier, `eslint-plugin-security`.
