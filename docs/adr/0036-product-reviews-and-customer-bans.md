# ADR 0036: Product reviews and customer bans

**Status:** accepted (2026-12-26). Requested by the client.

## Context
The owner wants customers to leave feedback on each product, in a section on the product page rather than only after an order. Many customers don't want to type, so a star rating must be enough on its own. The owner also wants to stop a customer whose behaviour isn't acceptable, configured from the admin panel.

Decisions taken with the owner: any signed-in customer can review (not only buyers); reviews show at once and the owner can hide any; a ban is an account ban, not an IP or device block.

## Decision
1. **A new `reviews` module** owns the `product_reviews` table (migration 0016). Other modules reach it only through ports: catalog gives product names and slugs (`forReviews`), orders answers "did this customer buy it?" (`forReviews`), and customers gives the account name (`forNotifications`) and the customer guard. Customers in turn uses the reviews module's `CustomerReviews` port for bans, erasure and the export.
2. **One review per customer per product** (unique index). It is 1 to 5 stars (required) and an optional comment of at most 1000 characters. A second review replaces the first. The writer must have a verified email; drafts and archived products take no reviews.
3. **Shown at once; the owner hides.** New reviews are `visible`. The owner hides or shows one in Admin → Reviews (owner only, audited). Editing a hidden review keeps it hidden, and its author is told that it's hidden.
4. **"Verified buyer"** is set when the review is written: the customer has an order with this product that is paid (or partly refunded) and not cancelled. It isn't recalculated later.
5. **Privacy (PDPA):** a review shows only the first name and last initial ("Nimali P."), a copy taken when it is written. The shop's DTOs never carry the customer id or email. Reviews are in the customer's data export, and erasing the account deletes them. The owner's email about a new review carries only the star count and a link to the admin page.
6. **Bans build on "Disable account".** The owner must give a reason (3–300 characters, stored in `customers.ban_reason`, shown to staff only, cleared when the ban is lifted or the account is deleted). A banned account is signed out everywhere and can't sign in, order or review (as before). Its reviews get `author_banned` and leave the shop until the ban is lifted. Its email stays taken, so it can't sign up again: the sign-up form answers as it does for any existing email. Public pages stay open to everyone.
7. **Caching:** the product page reads reviews through `unstable_cache`, tagged `reviews` and `reviews:<productId>`. Writing or hiding a review purges that product's tag after the transaction commits. A ban, an unban and an account deletion purge `reviews`.
8. **SEO:** the Product JSON-LD gets `aggregateRating` only when the page shows at least one review, from the same numbers the page shows (Google: structured data must match the visible content). No `Review` items are marked up.
9. **Accessibility:** the star picker is a radio group in a fieldset with a legend, so arrow keys and screen readers work natively. Each star has a text name ("4 stars, Very good"), every rating is also written in words, and the stars use burgundy on ivory.

## Consequences
- New: table `product_reviews`, enum `review_status`, column `customers.ban_reason`, actions `reviews.mine`, `reviews.save` and `reviews.set_hidden`, outbox message `review.posted`, and the Admin → Reviews page.
- `SetCustomerDisabledInput` now needs `reason` when `disabled` is true.
- Migration 0016 is additive. It must run on each Neon branch before code that reads the new table is deployed.
- A ban is per account. Someone who makes a new account with another email isn't blocked. `TODO(client)`: say whether IP or phone blocking is ever wanted. It would need its own decision (shared IPs are common on Sri Lankan mobile networks).
- `TODO(client)`: review rules for customers (what gets a review hidden) could be added to the Terms.
