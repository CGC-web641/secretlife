---
paths:
  - "server/modules/checkout/**"
  - "server/modules/orders/**"
  - "server/modules/uploads/**"
  - "server/modules/proofs/**"
  - "server/modules/notifications/**"
  - "server/modules/payments/**"
  - "server/modules/jobs/**"
  - "server/db/schema/**"
  - "app/(store)/**"
  - "app/(checkout)/**"
  - "app/order/**"
  - "app/proof/**"
---

# Legal and Standards Compliance (Sri Lanka)

**These are engineering rules derived from the laws below. They are not legal advice.** When a rule is unclear for a specific case, add `TODO(client)` and list it in the progress report so the owner can confirm with a lawyer.

## 1. Personal Data Protection Act, No. 9 of 2022 (as amended by Act No. 22 of 2025)
The core processing obligations (Part I) and the controller/processor obligations (Part III) apply from **1 January 2027**. Build as if they apply at launch. Secret Life is the **controller**. Neon, Cloudflare, Resend, Sentry and PayHere are **processors** or independent controllers.

| Principle | What the code must do |
|---|---|
| Lawful basis and transparency | Order data is processed **to perform the contract**. Show a privacy notice link at checkout and at photo upload. Marketing emails need **separate, unticked, opt-in consent** stored with a timestamp and wording version (`consents` table: subject, purpose, version, granted_at, withdrawn_at). |
| Purpose limitation | Customer photos are used **only** to design and print that order. Using them in a gallery, social post or ad needs **explicit written consent** recorded per order (`gallery_consent` + timestamp). Without consent, never copy photos out of the private bucket. |
| Data minimisation | Collect only: account (name, email, password hash, addresses), per-order phone, occasion/needed-by date, personalisation text, photos. No date of birth, NIC numbers, gender, or extra optional fields "just in case". |
| Accuracy | Customers can correct contact or delivery details until the order is in production (an order-portal action, audited). |
| Storage limitation | Follow the retention schedule: photos and proofs **15 days after shipping** (7 after cancelling); photos never ordered: when removed from the cart, or **7 days** after its last change; bank slips **1 year**; order records **7 years** (`TODO(client)`: accountant to confirm), with addresses anonymised after 2 years; logs **30 days**; backups **≤ 30 days**. Retention must be **automatic** (the jobs module), not manual. |
| Integrity and confidentiality | Follow `APP_SECURITY_GUIDELINES.md` (private bucket, signed URLs, 2FA for staff, encryption in transit, audit log for photo downloads). |
| Data subject rights | Customers can **download their data** and **delete their account** from `/account/privacy`. The owner also has admin tools to **export** (JSON) and **erase/anonymise** one customer's data within 30 days of a verified request. Erasure keeps the accounting records (totals, payment ids) and anonymises the personal fields. Every request and its outcome are audited. |
| Breach handling | Security alerts go to the owner. The incident runbook includes notifying the Data Protection Authority and affected customers as the Act requires. Never delete evidence (the audit log is append-only). |
| Cross-border transfer | Data is processed outside Sri Lanka (Neon in Singapore, Cloudflare global, email provider). List the processors and regions in the privacy policy (`docs/privacy-processors.md`, kept current when you add a vendor). |
| Children | Photos often show children. Never use them in marketing, even with general consent, without **explicit parental consent** for that purpose. Never run face recognition or any automated profiling on uploads. |

## 2. Electronic Transactions Act, No. 19 of 2006 (as amended)
Electronic contracts and records are valid, so keep a **reliable record of what the customer agreed to**:
- Store `terms_version` and `terms_accepted_at` on every order, and the exact checkbox text shown (versioned in `shared/legal/terms-versions.ts`).
- Order confirmations (email + `/order/[token]`) show the order number, items, total, delivery terms and the refund policy summary.
- Proof approval records `decided_at`, the IP and the proof version (already in the design). That's the customer's approval to print.

## 3. Consumer Affairs Authority Act, No. 9 of 2003 (fair trading)
- **Prices are in LKR**, shown clearly before checkout, with delivery fees and add-ons visible before payment. No hidden charges added after the customer clicks Pay.
- **Strikethrough ("was") prices must be real.** A discount shows the actual previous selling price. Don't invent inflated "original" prices. `discount_pct` applies to the real current price.
- "**Free delivery**" must show its condition (over Rs X) wherever it's advertised.
- **Refund/exchange policy** is shown before payment and linked from the footer. Personalised items: no change-of-mind returns, but **damaged or defective items must be remedied**. Never write copy that removes that right.
- No fake urgency (fake countdowns, "only 1 left" when that's untrue) and no fake reviews.

## 4. Tax
- `TODO(client)`: is the business VAT-registered? If yes, prices must say "inclusive of VAT" and invoices must carry the VAT number. Model it as a setting (`vat_registered`, `vat_number`). The default is not registered, with prices shown as final.

## 5. Payments: PCI DSS v4.0
- Card data is entered **only on PayHere's hosted checkout**. This keeps the site in the lightest PCI scope (SAQ A). **Any change** that would put card fields, an iframe we control, or card-related scripts on our pages needs explicit owner approval and a security review. Treat it as a blocked change.
- Follow `PAYHERE_SECURE_CHECKOUT.md` in full.

## 6. Accessibility: WCAG 2.2 Level AA
- Every interactive element is keyboard-reachable with visible focus. Inputs have labels. Errors are announced (`aria-live`) and described in text, not only in colour.
- Colour contrast ≥ 4.5:1 for text (3:1 for large text and UI components). Check the brand pink on white for small text.
- Target size ≥ 24×24 CSS px. Don't disable zoom. Respect `prefers-reduced-motion`.
- Images have meaningful `alt` text, and decorative ones `alt=""`. Upload slots announce their state ("Photo 2 of 4 uploaded").
- The end-to-end suite runs axe on key pages: no serious or critical violations allowed.

## 7. Other standards this project follows
- **OWASP ASVS 4.0 Level 2** and the **OWASP Top 10 (2021)**: see the security guide.
- **Google Search Essentials** (no cloaking, no doorway pages, structured data must match visible content): see the SEO guide.
- **The Twelve-Factor App** for config (environment, not code) and dev/prod parity.
- **Conventional Commits 1.0** and **Semantic Versioning** for release tags.
