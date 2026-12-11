# ADR 0008: Customer accounts design

**Status:** accepted · **Date:** 2026-12-10

## Context
Prompt 03B adds customer accounts: registration with an emailed 6-digit code, login, password reset, an account area, and the checkout gate. Several details weren't fixed by the prompt, or had to fit the composition root (ADR 0002), the staff-auth design (ADR 0007), the client-side cart and the static storefront.

## Decisions
1. **A session exists only after the email is verified.** Registration and an unverified login create no session. They return an encrypted *pending ticket* (SecretBox, context `customer-pending`, 30 min) kept in `__Host-sl_pending`, so the email never appears in a URL, form field or log. The ticket alone grants nothing: the code from the inbox is still needed.
2. **OTP codes are HMAC-SHA256 with `AUTH_SECRET`** over `otp:<purpose>:<email>:<code>` (a new required env var when deployed, separate from `AUTH_ENCRYPTION_KEY`). Only the newest code per (email, purpose) is checked; wrong attempts are counted in their own transaction, so a failed check can't be rolled back.
3. **The 60-second resend cooldown counts from the time inside the ticket**, not from the database. A database cooldown would behave differently for emails without an account (enumeration). Each resend returns a fresh ticket.
4. **Password reset also verifies the email**: entering the emailed code proves the address. It revokes every session and signs the customer in.
5. **Login limits count every attempt** in the window (5 per email+IP per 15 min, 30 per IP per hour), as staff login does (ADR 0007 §3). Never a permanent lock.
6. **Courtesy notices go through the outbox** (`customer.password_changed`, `customer.email_changed` with the old address encrypted, `customer.deleted`). Codes are sent immediately through the `EmailAdapter`, because the customer is waiting.
7. **Bot check behind a port.** `HumanVerifier` with `DisabledHumanVerifier` wired; Turnstile keys, widget and CSP changes are `TODO(client)`.
8. **A minimal orders read module** (`server/modules/orders`) serves My orders and implements the customers module's `CustomerOrders` port (deletion check, anonymising, export). Prompt 07 grows it; the port keeps customers from touching order tables.
9. **Deletion is blocked by open orders and by orders shipped in the last 14 days** (`SHIPPED_GRACE_MS`, `TODO(client)`), so a damaged-item claim can still be handled. Order rows stay for accounting with name, phone and address anonymised.
10. **Separate realms at the HTTP edge.** `runAction` takes a `resolveActor` per realm; `performAction` (staff) reads only `__Host-sl_session` and `performCustomerAction` only `__Host-sl_customer`. `auth: "customer"` admits only a customer actor, `auth: "staff"` only an admin actor. The customer cookie is `SameSite=Lax` (returning from PayHere and opening email links keep the session); writes are still origin-checked.
11. **The header learns the session from `GET /api/account/me`** (first name only, `no-store`) after the page loads, instead of reading cookies in the store layout. Reading cookies there would make every storefront page dynamic and uncacheable, which hurts speed and SEO.
12. **Checkout gate lives in the page**: `/checkout` calls `requireCustomerPage("/checkout", { verified: true })`. Not middleware (CVE-2025-29927); the order service (prompt 07) authorizes again.
13. **The cart survives login by staying in the browser.** It is React state in the root layout, and sign-in redirects are client-side navigations, so the cart is kept. Binding it to the customer server-side waits for the server cart (prompt 07).
14. **Shared form parts moved to `components/ui/form-parts.tsx`** (labelled fields, error summary, show/hide password, select, checkbox) so the staff and customer features share one accessible implementation. `server/http` may now import `shared/` (the client-safe leaf every layer may use) for the `returnTo` allowlist.

## Consequences
- `AUTH_SECRET` must be set in every deployed environment and in `.env` for local development.
- The full customer e2e journey needs a test database and email capture (prompt 16) and checkout (prompt 07).
- Removing the address limit race (two concurrent adds can make six) would need a row lock or count constraint; accepted for now (5 is a UX limit, not a security one).
