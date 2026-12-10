# API routes and server actions

Every endpoint follows the API contract in `APP_SECURITY_GUIDELINES.md` (API-1…API-12). Add a row whenever you add a route or server action.

| Method | Path / action | Auth | Same-origin | Rate limit | Body limit | Cache | Notes |
|---|---|---|---|---|---|---|---|
| GET | `/api/health` | public | n/a (read) | 60/min per IP | none | `private, no-store` | `{ status, checks: { database }, time }`; 200 ok, 503 degraded. Built with `handleRoute`. |

## Staff auth (prompt 03)

All server actions go through `performAction` (`server/http/action.ts`): same-origin check, 16 KiB body limit, strict Zod schema, actor from the `__Host-sl_session` cookie, `{ ok:false }` errors with no internals, one log line per failure. Responses are RSC payloads, never cached.

| Method | Path / action | Auth | Same-origin | Rate limit | Body limit | Cache | Notes |
|---|---|---|---|---|---|---|---|
| ACTION | `loginAction` (`/admin/login`) | public (password) | yes | 5 / 15 min per email+IP; 20 / h per IP; owner alert at 10 failures / h per account | 16 KiB | no-store | Sets a 15-min password-only session; redirects to `/admin/2fa` or `/admin/2fa/setup`. Same message for every failure. |
| ACTION | `verifyTotpAction` (`/admin/2fa`) | password-only session | yes | 5 wrong codes per session, then the session is revoked | 16 KiB | no-store | ±1 step, no replay. Rotates the session id. |
| ACTION | `verifyRecoveryCodeAction` (`/admin/2fa`) | password-only session | yes | shares the 5-attempt counter | 16 KiB | no-store | Each code works once. |
| ACTION | `confirmEnrolmentAction` (`/admin/2fa/setup`) | password-only session, 2FA off | yes | shares the 5-attempt counter | 16 KiB | no-store | Returns 10 recovery codes once. Rotates the session id. |
| ACTION | `acceptInviteAction` (`/admin/invite/[token]`) | invite token (48 h, single use) | yes | token entropy (256 bit) | 16 KiB | no-store | 404 unknown, 410 expired/used. Then 2FA setup. |
| ACTION | `requestPasswordResetAction` (`/admin/forgot-password`) | public | yes | 10 / h per IP; 3 / h per email | 16 KiB | no-store | Same answer whether or not the account exists. |
| ACTION | `resetPasswordAction` (`/admin/reset/[token]`) | reset token (30 min, single use) | yes | token entropy | 16 KiB | no-store | Revokes every session. |
| ACTION | `logoutAction` (admin header) | public (cookie) | yes | none | 16 KiB | no-store | Idempotent; clears the cookie. |
| ACTION | `logoutAllAction` (`/admin/settings/security`) | staff | yes | none | 16 KiB | no-store | Revokes every session of the caller. |
| ACTION | `revokeSessionAction` (`/admin/settings/security`) | staff (own sessions only) | yes | none | 16 KiB | no-store | 404 for another person's session. |
| ACTION | `inviteUserAction` (`/admin/settings/users`) | owner | yes | none | 16 KiB | no-store | Queues `admin.invite` (token encrypted in the outbox). |
| ACTION | `changeRoleAction` (`/admin/settings/users`) | owner | yes | none | 16 KiB | no-store | Last active owner can't be demoted. Revokes the target's sessions. |
| ACTION | `disableUserAction` (`/admin/settings/users`) | owner | yes | none | 16 KiB | no-store | Last active owner can't be disabled. Revokes the target's sessions. |

**Pages:** every page under `app/admin/(panel)` calls `requireAdminPage`/`loadAsAdmin` (checked by `server/__tests__/admin-guard-scan.unit.test.ts`). The sign-in pages in `app/admin/(auth)` are public by design. The panel layout's redirect to `/admin/login` is for convenience only; services authorize every call.
