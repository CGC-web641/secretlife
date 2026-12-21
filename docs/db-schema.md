# Database schema

The source of truth is the Drizzle schema in `server/db/schema/*.ts`. The migrations in `server/db/migrations/` are generated from it, and a drift test fails if the two diverge. This page is a map of the tables, not a column reference.

**Conventions (ADR 0003):**
- **IDs:** `uuid` primary keys supplied by the app (`Random`), with no database default.
- **Timestamps:** `timestamptz`, supplied by the app (`Clock`).
- **Money:** `integer` cents (LKR), with a `CHECK` that it isn't negative.
- **Closed sets:** `pgEnum`.
- **Emails:** stored lower-case, which a `CHECK` enforces.

## Relationships

```mermaid
erDiagram
  admin_users ||--o{ admin_sessions : ""
  admin_users ||--o{ admin_recovery_codes : ""
  admin_users ||--o{ admin_tokens : ""

  customers ||--o{ customer_addresses : ""
  customers ||--o{ customer_sessions : ""
  customers |o--o{ email_otps : ""
  customers ||--o{ consents : ""
  customers ||--o{ orders : "restrict"

  categories ||--o{ product_categories : ""
  products ||--o{ product_categories : ""
  products ||--o{ product_images : ""
  uploads ||--o{ product_images : "restrict"
  products ||--o{ product_sizes : ""
  frame_sizes ||--o{ product_sizes : "restrict"
  products ||--o{ product_colours : ""
  frame_colours ||--o{ product_colours : "restrict"

  orders ||--o{ order_items : ""
  products ||--o{ order_items : "restrict"
  order_items ||--o{ order_item_photos : ""
  uploads ||--o{ order_item_photos : "restrict"
  orders ||--o{ order_add_ons : ""
  add_ons ||--o{ order_add_ons : "restrict"
  orders ||--o{ order_events : ""
  orders |o--o{ consents : ""

  orders ||--o{ proofs : ""
  uploads ||--o{ proofs : "restrict"

  orders ||--o{ payment_attempts : "restrict"
  orders ||--o{ refunds : "restrict"
  payment_attempts ||--o{ refunds : "restrict"
  orders ||--o{ bank_verifications : "restrict"
  uploads ||--o{ bank_verifications : "restrict"

  orders ||--o{ production_checks : ""
  orders ||--o{ shipments : ""
  admin_users ||--o{ production_checks : "restrict"
  admin_users ||--o{ shipments : "restrict"
  admin_users ||--o{ refunds : "restrict"
  admin_users ||--o{ bank_verifications : "restrict"
```

An edge labelled `restrict` blocks deleting the parent. An unlabelled edge cascades. Orders and anything about money are never cascaded away.

## Tables

### Staff auth: `auth.ts`
| Table | Purpose |
|---|---|
| `admin_users` | Staff accounts: role `owner`/`designer`, status `invited`/`active`/`disabled`, argon2id password hash, encrypted TOTP secret, `totp_last_step` to stop code replay. An active user must have a password, and TOTP can't be enabled without a secret. |
| `admin_sessions` | Staff sessions, stored as a hash of the cookie value; `mfa_verified`, IP, user agent, expiry and revocation. |
| `admin_recovery_codes` | Hashed one-time 2FA recovery codes. |
| `admin_tokens` | Hashed invite and password-reset tokens (`admin_token_purpose`), single use. |

### Customers: `customers.ts`
| Table | Purpose |
|---|---|
| `customers` | Customer accounts: email (unique, lower-case), name, password hash, `email_verified_at`, status (`deleted` ⇔ `deleted_at`). Also holds the accepted terms and privacy versions and the marketing-consent snapshot (both fields or neither). |
| `customer_addresses` | Delivery addresses. `district` is the `lk_district` enum (25 districts) and the postal code is 5 digits. A partial unique index allows only one default address per customer. |
| `customer_sessions` | Customer sessions, hashed. They're separate from staff sessions, so the two identities never mix. |
| `email_otps` | 6-digit email codes stored as an HMAC, with a purpose (`otp_purpose`), expiry and `attempts ≤ max_attempts`. `customer_id` is nullable for sign-up before the account exists. |

### Catalogue: `catalog.ts`
| Table | Purpose |
|---|---|
| `categories` | Subcategories of the two main categories in `type`: `occasion` (Occasion) and `collection` (Wall Art) (slug, SEO fields, visibility, sort). |
| `products` | Personalised frames and wall art: photo slots (0 for wall art, at least 1 for personalised), text fields, real `discount_pct` 1–90, status, SEO fields. Wall art only: `stock_quantity` (≥ 0, optional) lowered by orders, and `sold_out`, which blocks checkout. A quantity of 0 blocks it too. `included` must be a JSON array. |
| `product_categories` | Many-to-many link between products and categories. |
| `product_images` | Product gallery. Links to an `uploads` row and requires `alt` text. |
| `frame_sizes`, `frame_colours` | Size and colour options. Labels and names are unique; colours are `#rrggbb`. |
| `product_sizes` | Price per product and size, in cents. |
| `product_colours` | Colours available for each product. |
| `add_ons` | Extras such as gift wrap: code `^[a-z0-9_]+$` and price in cents. |
| `slug_redirects` | Old slug → current entity (`slug_entity`), for 301s after a rename. |

### Orders: `orders.ts`
| Table | Purpose |
|---|---|
| `orders` | `number` is `SL` plus a sequence starting at 2052. Each order has a customer (`restrict`), a phone (`+947XXXXXXXX`), a contact and shipping snapshot, payment method, status and stage, and totals with a `CHECK` that they add up and are above 0. It records the accepted terms version, time and exact text (Electronic Transactions Act). Payment method is `card` or `bank` (cash on delivery was removed in migration 0004, ADR 0015). A cancellation needs a reason. |
| `order_items` | Snapshot of product, size and colour names and the unit price at order time, plus personalisation JSON. `stock_taken` is the wall art the line holds (null = not counted, 0 = returned; ADR 0033). |
| `order_item_photos` | Customer photos per item slot, pointing to `uploads`. |
| `order_add_ons` | Snapshot of add-on name and price. |
| `order_events` | Order timeline. Append-only: migration `0003` adds a trigger that rejects `UPDATE`. |

### Media: `media.ts`
| Table | Purpose |
|---|---|
| `uploads` | Every R2 object: purpose, status, owner type (`cart`/`order`/`customer`/`admin`), MIME type, size, dimensions, sha256 and retention dates. A verified upload must have its metadata, and a rejected one must have a reason. |

### Proofs: `proofs.ts`
| Table | Purpose |
|---|---|
| `proofs` | Proof versions per order: hashed token, decision (`pending`/`approved`/`changes_requested`), and who decided, when and from which IP. A decision must be complete (all of decision, time and decider, or none). `preview_upload_id` points to the watermarked WebP preview (null for PDF proofs). `evidence_note` (max 1000 chars) records how the customer answered when staff record the decision, so it is allowed only when `decided_by_type = 'staff'`. Indexed by `order_id` (migration 0005). `reminders_sent` (0–2) and `last_reminded_at` count the reminder emails queued by the proof-reminders job (migration 0007; set together). |

### Payments: `payments.ts`
| Table | Purpose |
|---|---|
| `payment_attempts` | One row per PayHere checkout started for an order. The amount is kept in PayHere's `0.00` string format alongside the cents. |
| `payment_events` | Every PayHere notify or retrieval result: signature valid, amount match, redacted payload. A partial unique index on (`payhere_payment_id`, `status_code`) deduplicates replays. It deliberately has no foreign key to `orders`, so forged or unknown notifications are still recorded. |
| `refunds` | Refunds issued by an admin against a payment attempt. |
| `bank_verifications` | A staff member's check of an uploaded bank slip. |

### Fulfilment: `fulfilment.ts`
| Table | Purpose |
|---|---|
| `production_checks` | Production checklist steps ticked by staff. |
| `shipments` | Courier and tracking number for each shipment. |

### Consents: `consents.ts`
| Table | Purpose |
|---|---|
| `consents` | PDPA consent history: purpose (`marketing_email`, `gallery`, `gallery_children`), wording version, `granted_at`, `withdrawn_at`. Marketing consent is per account; gallery consents are per order (`order_id` required). Partial unique indexes allow one active consent per purpose and scope. |

### Marketing: `marketing.ts`
| Table | Purpose |
|---|---|
| `newsletter_subscribers` | Footer sign-ups: email (unique, lower-case), consent version and wording, `requested_at`, `confirmed_at`, `unsubscribed_at`. On the list ⇔ confirmed and not unsubscribed (ADR 0030). |
| `email_campaigns` | The owner's special-offer and new-arrival emails: the words, optional image, number of recipients and how many were sent, `stopped_at`. Recipients are outbox rows. |

### System: `system.ts`
| Table | Purpose |
|---|---|
| `audit_log` | Append-only (trigger from migration `0001`). Records actor, action, entity, before/after, request id, IP and user agent. |
| `outbox` | Side effects (emails, alerts) queued inside the transaction and sent after it commits. Status `pending → processing → sent`, or back to `pending` with backoff, `dead` after 6 attempts. `processing` holds a 5-minute lease in `next_attempt_at`. Secrets in the payload (`tokenEnc`, `previousEmailEnc`) are replaced by `"[redacted]"` once sent. Indexes: `(status, next_attempt_at)` for delivery, `(created_at, id)` for the owner's message log (migration `0006`). |
| `rate_limits` | Fixed-window counters keyed by `sha256(key)`. |
| `settings` | Key → JSON value: shop settings such as `vat_registered`/`vat_number`. Notifications: `support_email`, `whatsapp_number`, `google_review_url` (`""` = review requests off), `quiet_hours_enabled`. |
| `job_runs` | One row per scheduled job run: `running`, `succeeded`, `failed` or `skipped` (another run held the lock), with counters in `stats`. The partial unique index `job_runs_one_running_uq (job) WHERE status = 'running'` is the job lock (ADR 0019, migration 0007). |
| `csp_reports` | Content-Security-Policy violation reports, trimmed. |

## Migrations
| File | What |
|---|---|
| `0000_system` | System tables (foundation). |
| `0001_audit_log_append_only` | Triggers that block `UPDATE`/`DELETE`/`TRUNCATE` on `audit_log`. |
| `0002_full_schema` | Every table above (generated). |
| `0003_order_events_no_update` | Custom: a trigger that blocks `UPDATE` on `order_events`. |
| `0007_remarkable_zarda` | Jobs (prompt 12): `job_status` gains `skipped`; the job lock index `job_runs_one_running_uq`; `proofs.reminders_sent` / `last_reminded_at` with their checks. Additive. |
| `0008_chubby_tattoo` | Indexes for the job sweeps: `payment_attempts (status, created_at)` and `shipments (shipped_at)`. |
| `0009_loving_nick_fury` | Dashboard (prompt 13): `orders_created_at_idx` on `orders (created_at)` for the period queries, and `customers_created_at_idx` on `customers (created_at, id)` for sign-up counts and the Admin → Customers keyset list. Additive. |

## Seeding
`server/db/seed/` fills a **local or development** database with the catalogue, two staff invites, two demo customers and six sample orders. It refuses to run when `APP_ENV=production` and is idempotent, so running it twice changes nothing. Never point it at a shared or remote database without asking first.
