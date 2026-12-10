---
paths:
  - "server/modules/payments/**"
  - "app/api/payhere/**"
  - "app/(checkout)/**"
  - "features/checkout/**"
  - "server/modules/checkout/**"
---

# Payment Rules (read `docs/PAYHERE_SECURE_CHECKOUT.md` in full before editing anything here)
- Card data **never** touches our pages (PayHere hosted checkout only, PCI SAQ A scope).
- The checkout **hash is generated on the server only**. The merchant secret and App credentials never reach the client.
- **Only** the verified notify path (merchant_id + constant-time `md5sig` + amount/currency match + event dedupe) or the reconciliation job (same function) may set `payment_status = paid` for card orders. **The return URL never changes state.**
- Amounts: integer cents internally. `toPayHereAmount()` (two decimals, no separators) only when building the form and verifying the notify.
- One `payhere_order_id` per attempt (`SL2052-1`, `-2`, …). Retries create new attempts and never re-price.
- State changes use conditional `UPDATE … WHERE status IN (...) RETURNING`. Zero rows means already handled: log and stop.
- Store notify payloads **redacted** (no card holder name or expiry; last 4 digits only).
- Any change in this area needs the payment guide §17 tests updated and passing. Unverified PayHere API details stay `TODO(payhere-docs)`.
