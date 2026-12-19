# 0026. The cart is saved in the customer's browser

Status: accepted (2026-12-19)

## Context
The cart and the checkout form lived only in React state. Any full page load (a refresh, a phone discarding the tab, returning from another site) emptied them, so customers had to upload their photos again. It also made page reloads unsafe for us: the stricter CSP needs a full reload between some pages. The order's idempotency key was made per visit, so refreshing while an order was being placed could create it twice.

## Decision
1. **Cart in local storage** (`sl_cart_v1`) for 7 days after its last change, shared by all tabs. It is read through type guards and rebuilt field by field. Prices in it are for display only: the server prices and validates every order.
2. **Photos** are kept as their upload ids, plus a JPEG preview of at most 200 px made in the browser. The stored originals are still never sent back to the customer. A photo without a preview (HEIC in most browsers) shows a tick. If storage is full, the cart is saved without previews.
3. **Checkout details in session storage** (`sl_checkout_v1`), because they include an address and a phone number: they go when the tab closes. They belong to the signed-in email, so another customer never sees them. The terms tick is never saved.
4. **The idempotency key belongs to the cart contents.** It is saved with the lines and replaced whenever they change, so a refresh or a second tab repeats the same order instead of creating another.
5. **Placing the order, signing out (here or everywhere) and submitting account deletion clear both.** Safer on shared computers; the cost is that a customer who signs out loses the cart.

## Alternatives
- **A cart in the database:** works across devices, but stores data about visitors who never order, and needs a table, a retention job and a request on every page. Not needed for this problem.
- **The cart in session storage too:** lost whenever the tab closes, which is common on phones.

## Consequences
- Someone who uses a shared computer and doesn't sign out leaves their cart, including small photo previews, there for up to 7 days.
- If an order was created but the reply was lost, retrying with the same cart returns that order, even if the delivery details were edited in between (as before).
- The 30-day cart cookie still owns the photos. Clearing cookies but not storage leaves a cart whose photos the server refuses; checkout then says which ones.
- `TODO(client)`: the privacy notice should mention what is kept in the browser and for how long.
- Uploaded photos that are never ordered have no deletion date on the server. This predates the change, but needs a retention rule.
