# ADR 0023: Bot protection (edge rate limits, Turnstile, counters)

**Status:** accepted · **Date:** 2026-12-17 · **Prompt:** 17 (retrofit of security guide §10)

## Context

Before prompt 17, every rate limit used the Postgres limiter (`rate_limits` table). That meant a flood was counted in the database, which is itself a database flood (guide §10.6). Turnstile existed only as a `turnstile_enabled` setting for checkout and a check inside the registration service, so it ran after the database work it was meant to protect. There was no alert when a flood or an OTP-sending spike happened.

## Decision

1. **Edge limiter first.** A new `EdgeLimiter` port uses the Workers Rate Limiting bindings `RL_AUTH` (10/min), `RL_WRITE` (20/min), `RL_API` (100/min) and `RL_REPORT` (30/min, CSP reports), keyed by `CF-Connecting-IP`.
   - `runAction` charges every server action before the same-origin check, Turnstile, the session lookup or any query. The default group is `api`; sign-in, sign-up, code and reset actions use `auth`; checkout, payment retry and bank slips use `write`.
   - `handleRoute` takes a **required** `edge` field, so a new route can't forget it. `exempt` is used only by `/api/payhere/notify` and `/api/cron/*`. Those routes are authenticated by md5sig and by the bearer secret, and must never be throttled (guide §10.1).
   - The limiter **fails open, loudly**: a missing binding or an error lets the request through, logs `edge_limit_unavailable` at most once a minute, and keeps a count. Failing closed would turn a Cloudflare incident into a full outage.
2. **The Postgres limiter keeps exact counters only.** It was removed where it only did per-IP flood control on reads and polling: health, `account/me`, quote, validate-cart, order-status polling, proof decisions and the cron route. It stays in two kinds of places:
   - The exact counters the guide names: login per email+IP, OTP sends per email, resets per email, payment retry per order, bank slips per order, checkout per customer and per phone, uploads per cart, and account changes per customer.
   - **Deviation:** the per-IP hourly caps on login, registration, OTP send/verify, password-reset requests, checkout (10/h) and upload signing (60/h). These are hour-scale abuse caps, not flood control. The edge budget is per minute and fails open, so removing them would weaken a limit, which CLAUDE.md forbids. They run only after the edge limiter (and Turnstile) has passed, so a flood never reaches them.
3. **Turnstile in `runAction`.** An action marked `human: true` verifies `cf-turnstile-response` with siteverify. The check runs right after the edge check and the same-origin check, before the strict schema, the session lookup and the handler. It fails closed on timeout, network error, `success: false` or a hostname that isn't ours, and a failure returns `HUMAN_CHECK_FAILED` (400).
   - Marked actions: customer register, login, verify-email resend, password resend, password reset request; admin login and admin password reset request.
   - Checkout is **not** human-checked: the customer is signed in and verified (guide §10.3). `turnstile_enabled` and the service-level checks were removed.
   - **Deviation:** the site key comes from the server env `TURNSTILE_SITE_KEY` and is passed to the forms as a prop. Prompt 17 suggested a `NEXT_PUBLIC_` build variable instead. SEC-2.6 allows only the app URL and analytics IDs as public env vars, and a server value can change without a rebuild.
   - With no keys (local development, tests), Turnstile is off on both sides. Staging and production refuse to start without both keys, and production refuses Cloudflare's test keys.
4. **Counters, not log lines.** A 429 is counted (`rate_limited`) and not logged. Each code email is counted too (`otp_sent`). Counts live in a per-isolate memory buffer and are flushed to `security_counters` (10-minute windows) after the response (`after()`), at most once a minute per isolate. A rejected request therefore does no database work.
   - The `security-alerts` job (every 5 minutes) emails the owner when there are more than 1,000 429s in 10 minutes or more than 50 codes in an hour, at most once an hour each.
   - The Overview shows both counts in a "Security" section.
   - Retention deletes counter windows after 30 days.

## Consequences

- Every new route must choose an edge group, or `exempt` with a reason; the type requires it. The route tests check the PayHere and cron exemptions.
- `wrangler.jsonc` declares the four bindings at the top level and in `env.staging` and `env.production`, because `ratelimits` isn't inherited. A unit test keeps them in line with `EDGE_LIMITS`. Each environment uses its own namespace ids.
- Counts are approximate: an isolate that is evicted before its flush loses at most a minute of counts. This is acceptable for alerting.
- Turnstile needs `challenges.cloudflare.com` in `script-src`/`frame-src` on the human pages (the CSP already allows it for those paths only) and a per-request nonce, so those pages are dynamic.
