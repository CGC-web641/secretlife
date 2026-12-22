# ADR 0029: Owner-edited home page content, and bank slips on the order card

**Status:** accepted (2026-12-20) · Amends ADR 0028, points 4 and 5, after the client's review.

## Decision
1. **Home page order:** banner, intro, occasions, new arrivals, how it works, special offers, customer feedback, our story, three promises (premium archival prints, island-wide delivery, personalised experience). The earlier promise strip under the intro is gone.
2. **Occasion covers** are 4:5 portrait on every screen size, with the name over the middle of the picture. An even tint and a shadow around the name keep it readable on pale pictures. Product covers have the same shape and size wherever products are listed (New arrivals, collections, search, related products). At the client's request these rows run almost edge to edge (up to 1920 px, 60 px at each side) and share the `.wide` and `.picture-grid` classes; the other sections keep the 1280 px column.
3. **The special offers panel and the customer feedback are settings** (`special_offer`, `customer_reviews`), edited in Settings → Home page by the owner. They reuse the settings validation, audit and cache purge, so there is no new table or migration.
4. **The panel still appears only while something is discounted.** With no text from the owner it states the biggest live discount.
5. **The panel's image is stored as an upload id.** The server accepts only a verified catalogue image, on save and again on read, so a customer's private file can never be published.
6. **There is no sample feedback.** The section is hidden until the owner adds real comments (Consumer Affairs Authority Act). The audit log records only how many comments there are: it is append-only, so a customer's name in it could never be erased.
7. **Bank slips are part of the staff order view** (`bankSlips`), read from the `payment.slip_submitted` events. They follow the order's personal-data rule: a designer doesn't see them while the customer's details are masked.
8. **Every WhatsApp and social link comes from Settings.** The hard-coded number in `lib/site.ts` is removed. A social network without a link isn't shown.

## Consequences
- Rounded corners are used for the newsletter field only, at the client's request.
- `CATALOG_CACHE_VERSION` is 5, because the shop identity's `socialLinks` changed shape.
- The top banners and the newsletter followed in ADR 0030.
- `TODO(client)`: portrait 4:5 cover photos for the occasions.
