# Prompt 16: E2E tests, CI/CD and deployment (TODO)

**Status:** not started. Deferred by the owner on 2026-12-17 so that prompts 15 (hardening), 17 (bot protection) and 18 (release checklist) go first.

The source prompt is `16_E2E_TESTS_CI_AND_DEPLOYMENT.md` in the prompt pack (`SecretLife-Backend-Prompts_002/backend-prompts/`). Branch when started: `feat/e2e-deploy`.

## Scope still to do
- **Part A:** Playwright suite (`tests/e2e/`): storefront, checkout card/COD/bank, admin auth, admin order flow, admin catalog, roles, security headers, a11y (axe), SEO, performance (Lighthouse, non-blocking). Includes `customer-account.spec.ts` (register → OTP → verified).
- **Part B:** `.github/workflows/ci.yml` (check, build, gitleaks + audit, sharded e2e) and `deploy.yml` (migrations first, OpenNext build, `wrangler deploy`, smoke test, Sentry release, manual rollback job).
- **Part C:** runbooks in `docs/deploy/01…07`, from accounts through operations.
- **Closing checks:** a staging deploy with its smoke test passing, and `wrangler deploy --dry-run --env production`.

## Overlap with work already done
- Prompt 15 adds gitleaks, the npm audit gate and Dependabot to CI, so prompt 16's `ci.yml` should extend that workflow rather than duplicate it.
- Prompt 18's release checks C-5 (e2e) and D-6 (migration in CI) stay **MANUAL / FAIL** until this prompt is done.
- **`next build` must run in CI.** `npm run check` doesn't build, which is how a broken production build reached `dev` in PR #16 (a `"use client"` export called from a server layout; fixed in prompt 15). `ci.yml` should run `npm run build` (or the OpenNext build) on every pull request.
- **Sentry release:** the deploy job must pass the commit as `--var SENTRY_RELEASE:$GITHUB_SHA`, so errors map to the exact commit (prompt 15). Source-map upload is optional and must stay private.
- **Deep health check:** point the uptime monitor at `/api/health/deep` with `Authorization: Bearer <CRON_SECRET>`, and add it to the post-deploy smoke test.
