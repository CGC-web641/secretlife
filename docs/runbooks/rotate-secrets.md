# Rotating secrets

Security guide §12. Rotate **immediately** when a secret may have been exposed, or when someone with access leaves. Otherwise rotate yearly: `AUTH_SECRET`, `CRON_SECRET`, the R2 keys and the PayHere App credentials.

Secrets live only in Cloudflare (Workers → Settings → Variables and secrets, one set per environment). Never in the repository, in chat, or on a laptop. Set each one with `wrangler secret put <NAME> --env <staging|production>`, or in the dashboard. Do staging first, check it, then production.

| Secret | Where to get the new value | What happens when it changes |
|---|---|---|
| `AUTH_SECRET` | `openssl rand -base64 32` | Codes already emailed (sign-up, reset) stop working; customers ask for a new one. Sessions are not affected: they live in the database (to end them, see [incident.md](incident.md)). |
| `AUTH_ENCRYPTION_KEY` | `openssl rand -base64 32` | **Don't just replace it.** Staff TOTP secrets are encrypted with it. Re-encrypt first (`TODO`: a re-encryption script), or have every staff member set up two-factor login again. |
| `CRON_SECRET` | `openssl rand -base64 48` | Update the external uptime monitor's `/api/health/deep` bearer and the VPS cron (if used) at the same time. |
| `DATABASE_URL` | Neon console → reset the role's password | Brief errors until the new value is live. Rotate the migration role separately. |
| `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` | Cloudflare → R2 → Manage API tokens: create the new token, then delete the old one | Signed upload and download links made with the old key stop working (they last minutes). |
| `RESEND_API_KEY` | Resend → API keys: create, then revoke the old one | Emails queue in the outbox and retry, so none are lost. |
| `PAYHERE_MERCHANT_SECRET` | PayHere merchant portal → Settings → Domains & Credentials | Notify signatures fail until both sides match. Rotate during a quiet hour; the reconciliation job catches up on missed confirmations. |
| `PAYHERE_APP_ID` / `PAYHERE_APP_SECRET` | PayHere portal → Settings → API keys | Refunds and payment look-ups fail until updated. |
| `TURNSTILE_SECRET_KEY` / `TURNSTILE_SITE_KEY` | Cloudflare → Turnstile → the widget → Rotate secret | Change both together; the app refuses to start with only one. |
| `SENTRY_DSN` | Sentry → project → Client Keys: create a key, disable the old one | Errors from the old key are dropped. |

After rotating:

1. Check `/api/health/deep` with the new `CRON_SECRET`. It should answer 200.
2. Sign in to the admin with two-factor login, and place a sandbox order on staging.
3. Note the rotation (date, secret name, reason; never the value) in the audit trail you keep with the owner.
