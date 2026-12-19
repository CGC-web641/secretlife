# Secure Production Checkout with PayHere — Engineering Guideline

**Project:** Secret Life (personalised photo frames & wall art, Sri Lanka)
**Stack:** Next.js 15 (App Router, Node.js runtime) · TypeScript · PostgreSQL (Prisma or Drizzle) · Cloudflare R2 · PayHere Checkout API
**Audience:** developers and AI coding agents (Claude Code) building the checkout and payment backend
**Status:** binding. Any deviation needs a written reason in the pull request.

> PayHere details in this document are based on PayHere's public developer docs (see [References](#20-references)). Before go-live, re-check the endpoint URLs, parameter names and the Retrieval/Refund API shapes against the current docs. Where this guide and PayHere's docs disagree, **PayHere's docs win**; update this file to match.

---

## 0. Rules for the AI agent

1. **Never weaken a control in this document** to make a test pass or a feature work. Stop and explain the conflict instead.
2. **Never put secrets in code, logs, test fixtures, commits or client bundles.** Read them only through `lib/server/env.ts`.
3. **All payment, pricing and order-state logic lives in `lib/server/**`** and runs only on the server (`import "server-only"`).
4. **Any change to `lib/server/payhere.ts`, the notify route or the order state machine must include tests** for every case in §17.
5. **Never invent PayHere behaviour.** If something isn't covered here or in PayHere's docs, leave a `// TODO(payhere-docs):` comment and flag it in your summary.

---

## 1. Non-negotiable rules (summary)

| # | Rule |
|---|---|
| R1 | **No card data touches our systems.** Customers enter card details only on PayHere's hosted checkout. We never collect, log or store card number, CVV or expiry. |
| R2 | **The server decides every price.** Totals, discounts, delivery fees and add-ons are recalculated from the database. Any price sent by the browser is ignored. |
| R3 | **The checkout hash is generated only on the server.** The merchant secret never reaches the browser. |
| R4 | **Only a verified server notification can mark an order paid** (notify_url + `md5sig` + amount/currency match). The `return_url` redirect never changes payment state. |
| R5 | **Payment state changes are atomic and happen once.** Use a conditional `UPDATE`, and unique constraints on PayHere `payment_id` and on each event. |
| R6 | **Guest orders are reached only through long random tokens**, never through sequential order numbers. |
| R7 | **Customer photos and bank slips are private, untrusted files.** They live in a private bucket behind signed, short-lived links, are type-checked, re-encoded and deleted on a schedule. |
| R8 | **The admin area needs two-factor login and role-based access**, and every payment or state change is audit-logged. |
| R9 | **Logs contain no secrets and no unnecessary personal data.** |
| R10 | **Sandbox and live are fully separate**: different merchant IDs, secrets, databases and buckets. |
| R11 | **One order is charged at most once.** A new card attempt is created only after the server has confirmed with PayHere that no earlier attempt for the order succeeded (*pre-flight check*, §7.3). An order has at most one open attempt at a time. A second successful payment is **never silently kept**: it's flagged and refunded (§7.3). |

---

## 2. Payment flow

```
Customer browser               Our server (Next.js)                         PayHere
────────────────               ────────────────────                         ───────
1. Fill checkout ──POST createOrder(input, idempotencyKey)──►
                               2. Validate (Zod), recompute prices from DB
                                  INSERT order + items + payment_attempt
                                  (status = pending) in one transaction
                ◄── 3. { checkoutUrl, fields{…, hash} } ─────
4. Auto-submit hidden form ─────────────────────────────────────────────►  5. Customer pays
                                                                            on PayHere page
                               ◄──────── 6. POST notify_url (server-to-server, form-encoded)
                               7. Verify merchant_id, md5sig, amount, currency
                                  Record event (unique) → conditional UPDATE → paid
                                  (optional) confirm with Retrieval API
                                  Queue confirmation email
                               ─────────── 200 OK ──────────────────────────►
8. Redirect to return_url ◄──────────────────────────────────────────────────
9. /checkout/complete?t=<token>  shows "Confirming payment…" and polls
   GET /api/orders/<token>/status until it is paid, failed or times out
```

**Key point:** steps 6 and 8 can arrive in either order. The return page must never assume the payment succeeded.

**Card payments only.** Cash on delivery and bank transfer never go through PayHere (see §11).

---

## 3. Configuration and secrets

### 3.1 Environment variables

The full, current list (with where each value lives) is in the repo's `.env.example`. The payment-related ones are:

```env
PAYHERE_MODE=disabled
PAYHERE_MERCHANT_ID=
PAYHERE_MERCHANT_SECRET=
PAYHERE_APP_ID=
PAYHERE_APP_SECRET=
```

- `PAYHERE_MODE` is `disabled | sandbox | live`. With `disabled`, the card option is hidden and createOrder rejects `card`; the PayHere secrets may be unset. **Production startup must accept `disabled` or `live`, and reject `sandbox`** (so test payments can never run on the real domain).

- **Merchant secret:** PayHere issues one per approved domain or app. Generate a separate one for each domain (sandbox or staging vs. `www.secretlife.lk`).
- **App ID / App Secret:** used only for PayHere's merchant APIs (Retrieval, Refund). Create them with the minimum permissions PayHere allows.
- Never prefix any of these with `NEXT_PUBLIC_`.
- `.env*` files go in `.gitignore`. Commit a `.env.example` with names only.
- Store production secrets in the hosting provider's encrypted environment settings. Rotate them immediately if they're exposed, and on staff changes.

### 3.2 Validate configuration at startup

```ts
// lib/server/env.ts
import "server-only";
import { z } from "zod";

const Env = z.object({
  APP_ENV: z.enum(["development", "test", "staging", "production"]),
  APP_URL: z.string().url(),
  PAYHERE_MODE: z.enum(["disabled", "sandbox", "live"]),
  // required only when PAYHERE_MODE !== "disabled" (checked with .superRefine below)
  PAYHERE_MERCHANT_ID: z.string().regex(/^\d+$/).optional(),
  PAYHERE_MERCHANT_SECRET: z.string().min(20).optional(),
  PAYHERE_APP_ID: z.string().min(1).optional(),
  PAYHERE_APP_SECRET: z.string().min(1).optional(),
  DATABASE_URL: z.string().url(),
  // …the rest
});

export const env = Env.parse(process.env);

if (env.APP_ENV === "production" && env.PAYHERE_MODE === "sandbox") {
  throw new Error("Refusing to start: production must use PAYHERE_MODE=live or disabled");
}
if (env.PAYHERE_MODE === "live" && !env.APP_URL.startsWith("https://")) {
  throw new Error("Refusing to start: live mode requires an HTTPS APP_URL");
}

export const PAYHERE_BASE = env.PAYHERE_MODE === "live" ? "https://www.payhere.lk" : "https://sandbox.payhere.lk";
export const PAYHERE_CHECKOUT_URL = `${PAYHERE_BASE}/pay/checkout`;
```

---

## 4. Data model (payment-relevant parts)

Store money as **integer cents** (`amount_cents INTEGER CHECK (amount_cents > 0)`), and currency as `'LKR'`.

```
orders
  id                uuid pk
  number            text unique        -- "SL2052", shown to humans only
  public_token      text unique        -- 32 random bytes, base64url (R6)
  idempotency_key   uuid unique        -- from the client (§5.3)
  payment_method    enum('card','cod','bank')
  payment_status    enum (see §4.1)
  stage             enum('awaiting_payment','new','designing','proof_sent','production','shipped','cancelled')
  subtotal_cents, addons_cents, shipping_cents, total_cents   -- all calculated on the server
  currency          text default 'LKR'
  customer_*, shipping_*, occasion, needed_by, gift_message
  created_at, updated_at, expires_at

order_items           -- unit price and options copied at order time (never re-read from the catalogue later)
order_item_photos     -- r2_key, original_name, mime, bytes, width, height, sha256, status('pending','verified','rejected')

payment_attempts
  id                uuid pk
  order_id          fk
  payhere_order_id  text unique        -- e.g. "SL2052-1" (attempt suffix, see §6.2)
  amount_cents, currency
  status            enum('pending','success','failed','cancelled','charged_back','expired','superseded')
  is_duplicate      boolean default false     -- a success on an order already paid by another attempt
  -- partial unique index: at most ONE row per order_id WHERE status = 'pending'
  payhere_payment_id text unique null
  created_at, updated_at

payment_events        -- append-only record of every notify received
  id, received_at, payhere_order_id, payhere_payment_id, status_code,
  sig_valid boolean, amount_match boolean, processed boolean,
  payload_redacted jsonb
  UNIQUE (payhere_payment_id, status_code)    -- duplicate-delivery guard

refunds               -- id, order_id, payment_attempt_id, amount_cents, reason, admin_id, payhere_ref, status, created_at
audit_log             -- id, actor_type('admin','system','payhere'), actor_id, action, entity, entity_id, before jsonb, after jsonb, ip, at
```

### 4.1 Payment status state machine

```
pending ──(notify 2)──► paid ──(refund)──► partially_refunded ──► refunded
   │                      └──(notify -3)──► charged_back
   ├──(notify -2)──► failed  ──(customer retries: new attempt)──► pending
   ├──(notify -1)──► cancelled ──(retry)──► pending
   └──(24h, no success)──► expired
```

- **Enforce transitions in SQL, not just in application code:**
  ```sql
  UPDATE orders SET payment_status = 'paid', stage = 'new', updated_at = now()
  WHERE id = $1 AND payment_status IN ('pending','failed','cancelled','expired')
  RETURNING id;
  ```
  Zero rows returned means the **order** was already handled. Then check the **attempt**: if this notice is a success for a *different* attempt than the one that paid the order, it's a **double payment**. Handle it with §7.3.3. Never just log it and stop.
- **A success notice for an `expired` order still marks it paid,** because the money was taken. Alert an admin.
- **`stage` moves to `new`** (production can start) only when:
  - card: `payment_status = paid`
  - bank: an admin has verified the slip
  - cash on delivery: an admin has confirmed the order by phone

---

## 5. Creating an order (server action)

### 5.1 Input validation (strict)

```ts
// lib/server/schemas.ts
export const CreateOrderInput = z.object({
  idempotencyKey: z.string().uuid(),
  paymentMethod: z.enum(["card", "cod", "bank"]),
  items: z.array(z.object({
    productId: z.string().uuid(),
    sizeId: z.string().uuid(),
    colourId: z.string().uuid(),
    qty: z.number().int().min(1).max(10),
    photoUploadIds: z.array(z.string().uuid()).max(12),
    personalisation: z.object({
      names: z.string().trim().max(80).optional(),
      date: z.string().trim().max(40).optional(),
      message: z.string().trim().max(160).optional(),
      title: z.string().trim().max(80).optional(),
    }).strict(),
    instructions: z.string().trim().max(500).optional(),
  }).strict()).min(1).max(20),
  addOnIds: z.array(z.string().uuid()).max(10),
  customer: z.object({
    firstName: z.string().trim().min(1).max(50),
    lastName: z.string().trim().max(50),
    email: z.string().trim().toLowerCase().email().max(254),
    phone: z.string().regex(/^(?:\+94|0)7\d{8}$/),
  }).strict(),
  shipping: z.object({
    address: z.string().trim().min(3).max(200),
    apartment: z.string().trim().max(100).optional(),
    city: z.string().trim().min(2).max(60),
    district: z.enum(SRI_LANKA_DISTRICTS),   // all 25
    postalCode: z.string().regex(/^\d{5}$/).optional(),
  }).strict(),
  occasion: z.string().max(40).optional(),
  neededBy: z.string().date().optional(),
  giftMessage: z.string().trim().max(300).optional(),
  proofChannel: z.enum(["whatsapp", "email"]),
  acceptedTerms: z.literal(true),
}).strict();
```

**Note: no field in this schema carries a price.**

### 5.2 Server-side pricing

- Load each product, size price, colour extra charge, discount and add-on from the database **inside the same transaction** that creates the order.
- Reject the order if a product is inactive, a size or colour isn't offered for that product, or a personalised item lacks its required photos.
- `unit = round((sizePrice + colourSurcharge) * (100 - discountPct) / 100)`, in integer cents. Round once, per unit, and document the rounding rule.
- `shipping = subtotal >= FREE_DELIVERY_CENTS ? 0 : DELIVERY_FEE_CENTS`. These thresholds come from the database or config, never from the browser.
- Copy the calculated prices into `order_items` (so later catalogue price changes don't alter past orders).

### 5.3 Idempotency and double-submit

- The browser creates a UUID `idempotencyKey` when checkout loads and sends it with "Place order". **Disable the button on click.**
- `orders.idempotency_key` is `UNIQUE`. If a request arrives with a key that already exists, return the **existing** order's response. Never create a second order.
- A retry after a failed or cancelled card payment creates a **new `payment_attempt`** for the same order, not a new order.

### 5.4 Rate limiting

Use a shared store (Upstash Redis or a Postgres table). In-memory counters don't work on serverless hosting.

| Endpoint | Limit |
|---|---|
| `createOrder` | 10 / hour per IP; 5 / hour per phone number |
| Payment retry (new attempt) | 5 / hour per order |
| Upload URL request | 30 per order; 60 / hour per IP |
| Order status / lookup by token | 60 / minute per IP |
| Admin login | 5 / 15 min per account + IP, then exponential back-off |

Respond with `429` and a generic message. Log the event without any form data.

### 5.5 CSRF and origin checks

- Next.js server actions already compare `Origin` with `Host`. Keep `serverActions.allowedOrigins` limited to production domains.
- Every custom POST route handler (except the PayHere notify route) must check that `Origin` is in `APP_URL`. Admin routes also need a CSRF token, or `SameSite=Strict` session cookies plus the `Origin` check.
- **The notify route is exempt from CSRF checks**, because PayHere calls it server-to-server without a token. It is protected by `md5sig` verification instead (§7).

---

## 6. Building the PayHere checkout request

### 6.1 Hash and amount helpers

```ts
// lib/server/payhere.ts
import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { env, PAYHERE_CHECKOUT_URL } from "./env";

const md5Upper = (s: string) => createHash("md5").update(s, "utf8").digest("hex").toUpperCase();
const SECRET_HASH = () => md5Upper(env.PAYHERE_MERCHANT_SECRET);

/** 419000 -> "4190.00". Exactly two decimals, no thousands separators. */
export function formatAmount(cents: number): string {
  if (!Number.isSafeInteger(cents) || cents <= 0) throw new Error("Invalid amount");
  return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;
}

/** hash = UPPER(MD5(merchant_id + order_id + amount + currency + UPPER(MD5(merchant_secret)))) */
export function checkoutHash(orderId: string, amount: string, currency: "LKR"): string {
  return md5Upper(env.PAYHERE_MERCHANT_ID + orderId + amount + currency + SECRET_HASH());
}

/** md5sig = UPPER(MD5(merchant_id + order_id + payhere_amount + payhere_currency + status_code + UPPER(MD5(merchant_secret)))) */
export function verifyNotifySig(p: { merchant_id: string; order_id: string; payhere_amount: string; payhere_currency: string; status_code: string; md5sig: string }): boolean {
  const expected = md5Upper(p.merchant_id + p.order_id + p.payhere_amount + p.payhere_currency + p.status_code + SECRET_HASH());
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(p.md5sig.toUpperCase(), "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}
```

**Unit tests for these helpers are mandatory.** Include a known-answer test that uses values from PayHere's sandbox.

### 6.2 Fields to send

Return these from the server action. The client puts them into a hidden `<form method="post" action={checkoutUrl}>` and submits it.

| Field | Value |
|---|---|
| `merchant_id` | `env.PAYHERE_MERCHANT_ID` |
| `return_url` | `${APP_URL}/checkout/complete?t=${order.public_token}` |
| `cancel_url` | `${APP_URL}/checkout?resume=${order.public_token}` |
| `notify_url` | `${APP_URL}/api/payhere/notify` (**HTTPS, public, never localhost**) |
| `order_id` | `payment_attempt.payhere_order_id`, e.g. `SL2052-1` (one per attempt, so a retry never reuses an ID) |
| `items` | Short description, e.g. `Secret Life order SL2052` (no personal data) |
| `currency` | `LKR` |
| `amount` | `formatAmount(order.total_cents)` |
| `first_name`, `last_name`, `email`, `phone`, `address`, `city`, `country` | From the validated order (`country = "Sri Lanka"`) |
| `hash` | `checkoutHash(order_id, amount, "LKR")` |
| `custom_1` | Optional: the internal attempt UUID. **Not covered by `md5sig`, so never trust it.** Look up the attempt by `order_id`. |

- **Never** return the merchant secret, the hashed secret or the App credentials to the client.
- Save the exact `amount` string and currency on the `payment_attempt`. The notify check compares against them.

### 6.3 Client-side submit

```tsx
// The form gets its fields only from the server response; no amount is ever typed on the client.
<form ref={formRef} method="post" action={checkout.url}>
  {Object.entries(checkout.fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
</form>
// useEffect(() => formRef.current?.submit(), [checkout]);
```

If you use PayHere's JavaScript SDK popup instead, the same rules apply. The hash still comes from the server. Add the SDK's domains to `script-src` and `frame-src` (§15).

---

## 7. Notify handler (`/api/payhere/notify`)

```ts
// app/api/payhere/notify/route.ts
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NotifySchema = z.object({
  merchant_id: z.string().regex(/^\d+$/),
  order_id: z.string().regex(/^SL\d+-\d+$/),
  payment_id: z.string().min(1).max(64),
  payhere_amount: z.string().regex(/^\d+\.\d{2}$/),
  payhere_currency: z.literal("LKR"),
  status_code: z.enum(["2", "0", "-1", "-2", "-3"]),
  md5sig: z.string().regex(/^[A-Fa-f0-9]{32}$/),
  method: z.string().max(32).optional(),
  status_message: z.string().max(255).optional(),
  card_holder_name: z.string().optional(),
  card_no: z.string().optional(),
  card_expiry: z.string().optional(),
  custom_1: z.string().optional(),
  custom_2: z.string().optional(),
}).passthrough();

export async function POST(req: Request) {
  const raw = Object.fromEntries((await req.formData()).entries());
  const parsed = NotifySchema.safeParse(raw);
  if (!parsed.success) { log.warn("payhere.notify.malformed"); return new Response("OK", { status: 200 }); }
  const p = parsed.data;

  if (p.merchant_id !== env.PAYHERE_MERCHANT_ID || !verifyNotifySig(p)) {
    await recordEvent(p, { sigValid: false });                 // redacted
    log.error("payhere.notify.bad_signature", { order_id: p.order_id });
    alertAdmin("PayHere notify signature failure");
    return new Response("OK", { status: 200 });
  }

  try {
    await processVerifiedNotify(p);                             // §7.1, one DB transaction
  } catch (e) {
    log.error("payhere.notify.processing_error", { order_id: p.order_id, err: String(e) });
    return new Response("Retry", { status: 500 });              // transient failure (e.g. DB down)
  }
  return new Response("OK", { status: 200 });
}
```

### 7.1 `processVerifiedNotify`, in one transaction

1. **Record the event.** Insert into `payment_events`. If `(payment_id, status_code)` already exists, the notice is a duplicate: stop and return.
2. **Find the attempt.** Look up the `payment_attempt` by `payhere_order_id = p.order_id`. If none exists, log it, alert an admin and stop.
3. **Check the amounts.** Require `p.payhere_amount === attempt.amount` (as strings) and `p.payhere_currency === attempt.currency`. A mismatch means `amount_match = false`: do **not** mark the order paid; alert an admin.
4. **Apply the status** with conditional UPDATEs (§4.1):
   - `2` → attempt `success`, store `payhere_payment_id` (unique), order `paid`, stage `new`.
   - `0` → no state change (still pending); record only.
   - `-1` → attempt `cancelled`.
   - `-2` → attempt `failed`.
   - `-3` → attempt `charged_back`, order `charged_back`. If not yet shipped, set stage `cancelled` and alert an admin.
5. **Write an `audit_log` entry** with `actor_type = 'payhere'`.
6. **After commit, queue side effects:** confirmation email and admin notification. Never send email inside the transaction.

**Response codes:**
- Reply `200` once an event is recorded, including duplicates and rejected events, so a bad notice isn't retried endlessly.
- Reply `5xx` only for transient failures on our side.
- **Don't rely on PayHere retrying.** The reconciliation job (§8.2) catches anything missed.

### 7.2 Redaction before storing or logging

- Drop `card_holder_name` and `card_expiry`.
- Keep only the last 4 digits of `card_no`.
- Drop `md5sig` from stored payloads once it has been verified.
- Never log the merchant secret or its hash.

---

### 7.3 Double-payment prevention (retry safety)

**The problem:** a customer pays on PayHere, but our server never receives the result (the network dropped, the browser closed, or the notification arrived late). The order still looks unpaid, so the customer tries again and is charged twice.

**PayHere has no idempotency-key header** (unlike Stripe's `Idempotency-Key`), so the gateway won't stop a second payment. We stop it ourselves in three layers.

#### 7.3.1 One open attempt per order
- A partial unique index allows only one `payment_attempts` row with `status = 'pending'` per order.
- `startCardPayment` / `retryCardPayment` take `SELECT … FOR UPDATE` on the order row first, so two tabs or two clicks can't create attempts in parallel. The loser gets "A payment for this order is already in progress".

#### 7.3.2 Pre-flight check before any retry
Before creating attempt *n+1*, for **every earlier attempt that isn't known to have failed** (status `pending`, `expired`, or `failed`/`cancelled` without a matching PayHere notification), the server **asks PayHere's Retrieval API** about that attempt's `payhere_order_id`:

| PayHere says | Action |
|---|---|
| A payment **succeeded** | Apply it through `processVerifiedNotify(source:'preflight')`. The order becomes paid. **No new attempt.** Respond "Good news, your earlier payment went through." |
| Pending or processing | **No new attempt.** "Your previous payment is still being processed. Please wait a few minutes." |
| Failed, cancelled, or no payment found **and** the attempt is ≥ 15 minutes old | Mark that attempt `superseded`. Once all earlier attempts are cleared, create attempt *n+1*. |
| No payment found but the attempt is < 15 minutes old | **No new attempt** (the customer may still be on PayHere's page in another tab). "Please wait {n} minutes before retrying." |
| **The Retrieval API errors or times out** | **Fail closed:** no new attempt. "We're still confirming your previous payment. Try again in a few minutes." Log it and alert if it keeps failing. |

The UI shows a "Retry payment" button **only** when the server returns `canRetry: true` from this check. The return page never offers "Pay again" on a timeout.

#### 7.3.3 If a double payment still happens (detection and remedy)
For example, two payments completed on PayHere before either notification arrived:
1. The second success notice is still verified and recorded. Its attempt becomes `success` with `is_duplicate = true`. **The money is never silently kept.**
2. Set `orders.needs_review = true`. Insert a `refunds` row (`reason = 'duplicate_payment'`, the full amount of the duplicate attempt, status `requested`). Alert the owner immediately (security/payments alert) and email the customer: "We received two payments for order SL2052. The extra payment will be refunded."
3. **The refund needs owner approval** in the admin (one click: "Refund duplicate payment"), which calls the Refund API (§12). A setting, `auto_refund_duplicates` (default **false**), can later make this automatic once the owner trusts it.
4. The dashboard shows an "Unresolved duplicate payments" counter until the refund succeeds.

#### 7.3.4 Expiry never guesses
The expiry job (§8.2) **runs the same Retrieval check before expiring** an attempt. An attempt whose status PayHere can't confirm stays `pending`, and is retried by the next job run, rather than being expired (which would make a retry possible).

## 8. Confirmation and reconciliation

### 8.1 Confirm through PayHere's Retrieval API (recommended)

After a status-`2` notice, a background job confirms the payment with PayHere's merchant Retrieval API, authenticated with App ID and App Secret through OAuth client credentials. Compare `order_id`, amount, currency and status. If they disagree, set `needs_review = true` and alert an admin. The order stays paid until an admin looks.

> `TODO(payhere-docs)`: confirm the token endpoint, the search endpoint and the response fields against the current Retrieval API docs before you implement this. Cache the access token until it expires, and never log it.

### 8.2 Daily reconciliation

- **Every night:** for each `pending` attempt older than 30 minutes, ask the Retrieval API for its status. Apply the result through the same `processVerifiedNotify` path, marked as coming from the reconciliation job.
- **Every hour:** attempts still `pending` after 24 hours are **checked with the Retrieval API first** (§7.3.4). PayHere says paid → mark paid. PayHere confirms not paid → `expired`, and so is the order. PayHere is unreachable → leave as `pending` and try next hour.
- **Every week:** compare PayHere's settlement report with orders marked `paid`, and flag any difference.

---

## 9. Return, cancel and status pages

- `/checkout/complete?t=<token>` **reads state only.** It shows "Confirming your payment…" and polls `GET /api/orders/<token>/status` (rate-limited, with no personal data in the response) every 2 seconds, for up to 60 seconds:
  - `paid` → success screen
  - `failed`/`cancelled` → "Payment didn't go through", with a retry button that creates a new attempt
  - still pending after 60 seconds → "We're still confirming. We'll email you", and the reconciliation job finishes the job
- **Ignore any status, amount or `order_id` in the return URL's query string.**
- `cancel_url` returns to checkout with the cart and photos kept, and offers a retry or a different payment method.
- Pages keyed by a token send `Referrer-Policy: no-referrer` and `X-Robots-Tag: noindex`, and are never cached by a CDN (`Cache-Control: private, no-store`).

---

## 10. Order access for guests

- `public_token` = `crypto.randomBytes(32).toString("base64url")`. Compare tokens in constant time. Don't accept the human order number alone anywhere a customer can see order details.
- Proof-approval links are `/proof/<proofToken>` (a separate token, one per proof). Approving or requesting changes is a POST with an `Origin` check, recorded in `audit_log` with the timestamp and IP.
- The "track my order" lookup by order number needs order number **and** phone number. It shows only status, never the address or photos.

---

## 11. Cash on delivery and bank transfer

- These orders get `payment_status = pending` and `stage = awaiting_payment` with **no PayHere attempt**.
- **Cash on delivery:** an admin confirms the order by phone, which moves it to stage `new` and records the action in the audit log. The order is marked `paid` only when the courier's collection is reconciled. Limit cash-on-delivery orders: at most 2 open ones per phone number, plus an optional maximum order value.
- **Bank transfer:**
  - The slip upload follows §13.
  - Only an `owner`-role admin can mark the order paid, after checking the slip against the bank statement.
  - Record who checked it, when, and the bank reference.
- **No customer action can ever set `payment_status = paid`.**

---

## 12. Refunds and chargebacks

- Refunds are an `owner`-only admin action with a required reason, sent through PayHere's Refund API (or the PayHere merchant portal, then recorded manually). Insert a `refunds` row first with status `requested`, then update it from the API response. Never refund more than was paid in total.
- `-3` (chargeback): stop production, alert the owner, and keep the proof-approval record and delivery evidence for the dispute.
- Personalised items: show the refund policy at checkout (customers already tick a box agreeing to it) and link it from the footer.

> `TODO(payhere-docs)`: confirm the Refund API endpoint, the parameters and whether partial refunds are allowed.

---

## 13. Upload security (customer photos and bank slips)

- **Bucket:** private R2 bucket, no public access, and CORS limited to `APP_URL` for `PUT`.
- **Requesting an upload:** the server checks that the order or cart session is valid and within rate limits. It then issues a **signed PUT URL that expires in 5 minutes**, locked to the declared `Content-Type` (`image/jpeg|png|webp|heic`, or `application/pdf` for slips) and the exact declared `Content-Length` (maximum 25 MB for photos, 5 MB for slips). Object keys are random: `uploads/{orderId}/{uuid}`. **Never use the customer's file name in the key.**
- **After upload (server-side job):**
  1. Check the object size, and read the first bytes to confirm the real file type ("magic bytes"). Reject mismatches.
  2. Re-encode with `sharp` to strip all metadata, including GPS location. Keep the re-encoded file as the working original, and make a separate thumbnail.
  3. Record `sha256`, dimensions and `status = verified`.
  4. Flag low-resolution photos for the size the customer ordered.
- **Downloads (admin):** signed GET URLs that expire in 10 minutes, with `Content-Disposition: attachment`. Never serve user files from our own domain as inline HTML or SVG.
- **Retention:** delete originals and proofs 15 days after an order is shipped and 7 days after it is cancelled (ADR 0027); keep the order record. Delete bank slips after 1 year (or the period the client's accountant requires). Run this as a scheduled job, with a log entry per deletion run.

---

## 14. Admin security

- **Accounts:** sign-in through Auth.js. Passwords hashed with **argon2id**. **Two-factor login (TOTP authenticator app) is required** for every admin, with recovery codes stored as hashes.
- **Roles:**
  - `owner`: everything, including payments, refunds, marking orders paid and settings.
  - `designer`: orders and photos, proofs and production stages. **No** refunds, payment changes, customer exports or settings.
- **Sessions:** HttpOnly, Secure, `SameSite=Strict` cookies. 30-minute idle timeout, 8-hour absolute limit. Rotate the session on login and on privilege changes.
- **Every admin mutation** writes to `audit_log` with before and after values.
- Admin routes send `X-Robots-Tag: noindex` and are excluded in `robots.txt`.
- Turn off directory listing and default error pages that reveal stack traces.

---

## 15. HTTP security headers

Apply these in `middleware.ts`. Use a per-request nonce for scripts.

```
Strict-Transport-Security: max-age=63072000; includeSubDomains
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin        (no-referrer on token pages)
Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()
X-Frame-Options: DENY
Content-Security-Policy:
  default-src 'self';
  script-src 'self' 'nonce-{NONCE}' 'strict-dynamic' https://www.payhere.lk;
  style-src 'self' 'unsafe-inline';
  img-src 'self' data: blob: https://*.r2.cloudflarestorage.com;
  connect-src 'self' https://*.r2.cloudflarestorage.com;
  frame-src https://www.payhere.lk;
  form-action 'self' https://www.payhere.lk;
  frame-ancestors 'none';
  base-uri 'self';
  object-src 'none';
  upgrade-insecure-requests
```

- In sandbox mode, use `https://sandbox.payhere.lk` in place of `www.payhere.lk`. Build the policy from `PAYHERE_BASE`.
- **`form-action` must include PayHere's domain**, or the browser blocks the checkout form.
- `blob:` in `img-src` is needed for the local photo previews.
- Only add HSTS `preload` once every subdomain, including the client's email hosting, works over HTTPS.

---

## 16. Logging, monitoring and privacy

- **Structured logs** (JSON) with `request_id`, `order_number`, `attempt_id` and `payhere_payment_id`.
- **Never log:**
  - secrets, tokens, cookies or `Authorization` headers
  - the raw `md5sig`
  - full addresses, emails, phone numbers or card fields
  - photo URLs that contain signatures
- **Error monitoring** (e.g. Sentry) with personal-data scrubbing turned on and request bodies turned off.
- **Alerts** (email or WhatsApp to the owner) for: signature failure, amount mismatch, unknown order, chargeback, a success notice on an expired order, reconciliation differences, and repeated admin login failures.
- **Dependencies:** a lockfile is committed. Dependabot or Renovate is on. `npm audit --omit=dev` runs in CI; high or critical findings block deployment.
- **Backups:** daily database backups kept for at least 7 days, with a **tested restore** before go-live.
- **Privacy (Sri Lanka Personal Data Protection Act, No. 9 of 2022):**
  - A privacy policy page.
  - Clear consent at photo upload ("used only to design and print your order").
  - The retention rules in §13.
  - A documented process for handling deletion and access requests.
  - Keep only the personal data you need.

---

## 17. Required tests

Use PayHere **sandbox** credentials and the test cards from PayHere's sandbox docs. For local notify testing, use a tunnel (ngrok or cloudflared), because PayHere can't reach localhost.

| # | Scenario | Expected |
|---|---|---|
| T1 | Normal payment (status 2) | Order `paid`, stage `new`, one email sent |
| T2 | Same notice delivered twice | Second is ignored; no duplicate email or state change |
| T3 | Wrong `md5sig` | Rejected, alert sent, order unchanged |
| T4 | Valid signature, `merchant_id` from another account | Rejected |
| T5 | Valid signature, amount differs from the attempt | Not marked paid; alert sent |
| T6 | Notice for an unknown `order_id` | Logged, alert sent, `200` returned |
| T7 | Status `0`, then `2` | Pending, then paid |
| T8 | Status `-2`, then a customer retry | New attempt `SL…-2`, then paid |
| T9 | Status `-3` after paid | `charged_back`, production stopped, alert sent |
| T10 | Customer returns before the notice arrives | Page shows "Confirming…", then paid |
| T11 | Return URL changed by hand (`?status=2`) | No effect |
| T12 | Client sends a changed price, quantity or extra field | Rejected by the strict schema; the server price is used |
| T13 | Double-clicking "Place order" or retrying the network request | Exactly one order |
| T14 | Success notice for an `expired` order | Marked paid, alert sent |
| T15 | `formatAmount` edge cases (1, 99, 100, 419000, 0, -1, 1.5) | Correct strings; throws on invalid input |
| T16 | Non-image file renamed to `.jpg` | Rejected after upload |
| T17 | Designer role tries a refund or marking paid | `403` |
| T18 | Admin login brute force | Rate-limited, alert sent |
| T19 | Checkout page CSP | PayHere form submits; inline scripts without a nonce are blocked |
| T20 | Reconciliation finds a paid attempt whose notice was missed | Order marked paid by the reconciliation job |
| T21 | Attempt 1 paid at PayHere, notice lost; customer clicks Retry | Pre-flight finds the success → order paid, **no attempt 2 created** |
| T22 | Retry while attempt 1 is < 15 min old with no PayHere record | Blocked with a wait message, no new attempt |
| T23 | Retry when the Retrieval API is down | Blocked (fails closed), no new attempt, logged |
| T24 | Two parallel retry requests (two tabs) | Exactly one attempt is created; the other gets "already in progress" |
| T25 | Success notices arrive for both attempt 1 and attempt 2 | The order is paid once; attempt 2 is `is_duplicate`; a duplicate refund request is created; owner alert and customer email sent |
| T26 | The expiry job meets a pending attempt PayHere says is paid | Marked paid, **not** expired |
| T27 | The expiry job meets a pending attempt and PayHere is unreachable | Stays pending, retried next hour |

---

## 18. Go-live checklist

- [ ] The live domain is approved in PayHere, and a **live** merchant secret has been generated for it.
- [ ] Production environment uses `PAYHERE_MODE=live` (or `disabled` before PayHere approval), and startup validation passes.
- [ ] `notify_url` is reachable over HTTPS from the internet, and a live low-value test payment succeeds end to end. Refund that test.
- [ ] All tests in §17 pass in sandbox, and CI is green.
- [ ] The CSP has been checked on the live checkout. There are no console CSP errors except expected reports.
- [ ] Reconciliation and expiry jobs are scheduled and have run once successfully.
- [ ] Alerts reach the owner.
- [ ] Backups are on, and a restore has been tested.
- [ ] Admin accounts have two-factor login, and default or test accounts have been removed.
- [ ] The R2 bucket is private, and its CORS is limited to the production domain.
- [ ] The privacy policy, refund policy and terms pages are published and linked from checkout.
- [ ] Sandbox credentials are absent from the production environment.

---

## 19. Out of scope (don't build)

- Storing cards or tokenising them for repeat purchases (PayHere's Preapproval and Recurring APIs aren't needed).
- Any custom card form or card fields on our pages.
- Accepting payment confirmation from the browser, from email or from WhatsApp messages.
- Customer accounts and passwords. Guest checkout with tokens is enough for now.

---

## 20. References

- PayHere Checkout API: https://support.payhere.lk/api-&-mobile-sdk/checkout-api
- PayHere JavaScript SDK: https://support.payhere.lk/api-&-mobile-sdk/javascript-sdk
- PayHere notification verification (`md5sig`), as shown in the Authorize/Preapproval docs: https://support.payhere.lk/api-&-mobile-sdk/authorize-api
- PayHere fees: https://www.payhere.lk/fees
- OWASP ASVS 4.0 (verification standard used for §5, §13, §14): https://owasp.org/www-project-application-security-verification-standard/
