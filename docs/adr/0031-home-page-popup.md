# ADR 0031: Home page pop-up for new arrivals and special offers

**Status:** accepted (2026-12-21) · Extends ADR 0029 (owner-edited home content). The client asked for it and gave the format.

## Decision
1. **One setting, `promo_popup`,** in Settings → Home page: on or off, new arrivals or special offers, an optional picture with a description, the button's words and an optional small line. No new table.
2. **It shows the products themselves:** the 9 newest, or the 9 biggest live discounts, in a grid like the client's example. Each photo opens its product. The owner can use their own picture instead (a verified catalogue image, as for the banners).
3. **Home page only, 4 seconds after it loads.** Google can rank pages lower when a pop-up covers them for visitors from search on phones, and a pop-up would interrupt people choosing a frame or paying.
4. **Once per visitor, until there is news.** The browser remembers what it has been shown (`secretlife:popup-seen`: ids of products, discounts or pictures, the last 100). A new product, a changed discount or a new picture shows it again. A product leaving the list doesn't.
5. **It waits** while someone is typing, has the cart or a menu open, or is in another tab.
6. **It doesn't show when its page would be empty:** no live discount, or no new arrivals. The small line is empty by default, because "Limited time offer" must be true (Consumer Affairs Authority Act).
7. **Accessible:** a labelled dialog that takes and returns focus, and closes with its button, Esc or a click outside.

## Consequences
- `CATALOG_CACHE_VERSION` is 7, because the home content gained `popup`.
- The privacy page says the browser remembers which pop-up was seen. `TODO(client)`: the lawyer should check that sentence.
