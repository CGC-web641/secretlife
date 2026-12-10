# ADR 0007: Staff authentication design

**Status:** accepted · **Date:** 2026-12-10

## Context
Prompt 03 builds staff login with 2FA. A few choices weren't fixed by the prompt, or had to be adapted to the composition-root architecture (ADR 0002), Next.js 16 and the decision that customer accounts exist (prompt 03B).

## Decisions
1. **An admin actor always means MFA passed.** A password-only session resolves to `anonymous`, so `requireAdmin(rc)` / `requireRole(rc, …)` imply the prompt's `{ mfa: true }`. The 2FA steps take the session cookie directly instead of an actor. One fewer flag to forget.
2. **Password-only sessions live 15 minutes** (full sessions: 30 min idle, 8 h absolute). The prompt leaves this open; a short window limits a stolen password-only cookie.
3. **Lockout uses the shared rate limiter**, not the `failed_attempts`/`locked_until` columns: 5 per email+IP per 15 min, 20 per IP per hour, owner alert on exactly the 10th failure per account per hour. Every attempt in the window counts, not only failures (the limiter has one `hit` operation); a legitimate user signs in once, so this is stricter, not looser. Nothing locks permanently. The two columns stay unused for now.
4. **Emailed tokens are encrypted in the outbox.** Invite and reset links need the raw token, but the database keeps only its hash. The outbox payload carries the token encrypted with `AUTH_ENCRYPTION_KEY` (AES-256-GCM, bound to message type and user). The notifications module decrypts it when sending.
5. **`SecretBox`** (`server/lib/secret-box.ts`) encrypts small secrets with a context string as associated data, so a ciphertext copied to another row or purpose doesn't decrypt. Used for TOTP secrets and outbox tokens.
6. **Password hashing and policy live in `server/modules/identity-shared/`** from the start (prompt 03B asks for this extraction), with the 10k common-password list from SecLists (MIT) as a TS module, about 83 KB in the Worker bundle.
7. **Role changes and disabling revoke all of that user's sessions** (the prompt allows rotate or revoke). The person signs in again with the new role.
8. **Recovery codes** are 16 symbols from a 31-character alphabet without look-alikes (about 79 bits), generated with rejection sampling, stored as sha256.
9. **QR codes are drawn on the server** with `uqr` (MIT, no dependencies) as an SVG path in a React component. No external service and no raw HTML.
10. **Cookies, actions and page guards live at the HTTP edge** (`server/http/admin-cookie.ts`, `action.ts`, `next-admin.ts`). The auth module stays framework-free. `runAction` is the testable core; `performAction` binds it to Next's `headers()`/`cookies()`.
11. **Route groups:** `app/admin/(auth)` (sign-in pages, no guard) and `app/admin/(panel)` (guarded). URLs don't change.

## Consequences
- The notifications module must render `admin.invite`, `admin.password_reset` and `security.login_failures` from the outbox, decrypting `tokenEnc` with the same context string.
- Changing `AUTH_ENCRYPTION_KEY` makes stored TOTP secrets unreadable: every staff member would have to set up 2FA again. Key rotation needs a re-encryption script first.
- Prompt 03B reuses `identity-shared`, `SecretBox`, `runAction` and the session pattern with its own tables and cookie.
