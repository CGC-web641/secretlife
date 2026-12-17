# Incident response runbook

For the owner and whoever looks after the site. Security guide §14.3. Keep it short enough to follow under stress.

## 1. Contain (first 30 minutes)

| Situation | Do this |
|---|---|
| A secret may have leaked (in a chat, a screenshot, a commit, a laptop) | Rotate it now: see [rotate-secrets.md](rotate-secrets.md). |
| A staff account may be compromised | Admin → Staff → disable the user. That ends their sessions. Then reset their password and two-factor login. |
| Customer or staff sessions may be stolen | Sessions live in the database, so rotating a secret does **not** end them. A customer can end their own (Account → Devices → sign out everywhere); staff are disabled as above. To end **every** session at once, a developer runs `delete from customer_sessions;` and/or `delete from admin_sessions;` in the Neon console (production branch). `TODO`: an owner button for this. |
| A route is being abused or is leaking data | Cloudflare dashboard → Security → WAF → add a custom rule that blocks that path. It takes effect in seconds and needs no deploy. |
| The whole store must stop | Cloudflare dashboard → Rules → add a rule that serves a maintenance response for every path except `/api/payhere/notify` and `/api/cron/*`. PayHere must still be able to confirm payments. |
| A flood of traffic | Cloudflare → Security → turn on "Under Attack" mode. The edge budgets (ADR 0023) already cap what reaches the database. |

## 2. Assess

- **Admin → Audit log:** filter by actor, action and time. Every staff change, export and photo download is there, with IP and user agent.
- **Cloudflare → Workers → Logs:** search by `requestId`. Logs hold no personal data; the request id links a log line to the audit log.
- **Sentry:** errors by release (git SHA) and `requestId` tag.
- **Admin → Overview → Security:** rate-limited requests, failed bot checks, OTP sends and CSP reports per hour.
- Write down what data was touched, whose, and between which times. You need this for step 3.

## 3. Notify

- **The owner:** immediately.
- **Affected customers and the Data Protection Authority:** as the Personal Data Protection Act No. 9 of 2022 requires once its obligations apply (1 January 2027). `TODO(client)`: confirm the deadlines and wording with the lawyer before go-live.
- **PayHere:** if payments, the merchant secret or the App credentials are involved.
- **Cloudflare / Neon / Resend support:** if their platform is the cause.

## 4. Fix and review

1. Patch the cause on a branch. Start with a failing regression test (testing rules).
2. Deploy through the normal pull request into `dev`, then release.
3. Write a short note in `docs/incidents/YYYY-MM-DD.md`: what happened, impact, timeline, fix, and what changes so it doesn't happen again.
