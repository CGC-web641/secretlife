# ADR 0028: Storefront refresh and product search

**Status:** accepted (2026-12-19) · Follows the "Secret Life homepage refresh" design.

## Decision
1. **Palette tokens** (ivory, paper, ink, stone, burgundy, brass, line) replace blush and cream on the storefront. The admin panel keeps its own accents.
2. **Two typefaces, self-hosted:** Montserrat for text, Cormorant Garamond for headings and product names. The wordmark is option A, "gallery caps". Its tagline is switched off in `Header.tsx` while the owner compares the two.
3. **The header is solid and sticky everywhere.** It takes its own space, so it never covers the banner. WhatsApp is a floating button at every width (owner, 2026-12-19), not a header link.
4. **Banners** live in `features/home/banners.ts`, each with landscape and 4:5 phone artwork, chosen with `<picture>`. They are shown whole and never move by themselves. Only the first one is loaded with priority.
5. **The home page has the design's sections only.** The pill row, the gift finder, the wall-art block and the brand story are gone; their collections are still linked from the menu and footer.
6. **Empty sections are hidden.** "Special offers" states the biggest discount that is live, so it can't promise one that has ended.
7. **Search filters in the browser.** `/search` is prerendered with every product and matches words in product names. It needs no API, rate limit or database query per search. It is `noindex, follow` (SEO guide §2) and uses the catalogue CSP, like the other prerendered pages.

## Consequences
- The search page holds every product card. Past a few hundred products, move the matching to the server.
- Contact details in the footer and chat button come from the owner's settings.
- `TODO(client)`: final 4:5 phone banner. The current one is arranged from the desktop artwork.
- `TODO(client)`: the desktop artwork says "CALANDERS" (should be "CALENDARS").
- `TODO(client)`: a new logo file and favicon in `public/brand/`, which still show the old wordmark.
