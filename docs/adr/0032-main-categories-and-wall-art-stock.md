# ADR 0032: Two main categories, and wall art stock set by the owner

**Status:** accepted (2026-12-21), points 4 and 5 amended by ADR 0033 · Extends ADR 0009 (catalogue) and ADR 0028 (storefront refresh). Requested by the client.

## Context
Wall art and occasions shared one list and one home page section. The client wants two main categories, **Occasion** and **Wall Art**, each with its own subcategories, and stock labels on wall art.

## Decision
1. **The main category is the existing `categories.type`.** Each row in `categories` is a subcategory of Occasion (`occasion`) or Wall Art (`collection`). The stored value `collection` is kept, because renaming an enum value would break the running version during a deploy. Labels come from `CATEGORY_LABELS`.
2. **In the product form, the category sets the product kind:** Occasion means a personalised frame, Wall Art means a ready-made print. The server doesn't refuse a product in the other category's subcategory, so older products still save.
3. **`/collections/wall-art` always lists all wall art.** A category with that slug only supplies the words, and isn't shown as a tile beside its own subcategories. The header has one Wall Art link, so the menu doesn't grow with each subcategory.
4. **Stock is two independent columns on `products`:** `stock_quantity` (optional) and `sold_out`. Only `sold_out` decides whether the product can be ordered. A quantity of 0 doesn't make it sold out. The database allows both on wall art only.
5. **Sold out blocks checkout, not the cart.** `validateCart` stops step 1, and `createOrder` checks again inside the order transaction.
6. **The quantity of a sold-out product never leaves the server** in public data. Search engines and the product feed see it as out of stock.

## Consequences
- Orders don't reduce the quantity, and a customer can order more than the number shown. `TODO(client)`: should they? It would need stock to be held during payment and put back when an order is cancelled or expires.
- `CATALOG_CACHE_VERSION` is 8. Migration `0013_wall_art_stock` adds two columns and two checks; existing products start in stock with no quantity.
- Collections in `categories` that aren't wall art would now appear under Wall Art. The owner can move them to Occasion.
