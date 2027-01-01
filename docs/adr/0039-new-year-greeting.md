# ADR 0039: New Year greeting with fireworks

**Status:** accepted (2027-01-01) · Temporary: remove after 7 January 2027. Requested by the client. Replaces ADR 0035 (Christmas), except its rule 5a on stacked pop-ups.

## Context
Christmas is over, and its snow and greeting had switched themselves off. The owner supplied a New Year pop-up with an animation and wants it shown for a week.

## Decision
1. **A fixed window, in code:** 1 January 00:00 to the end of 7 January 2027, Sri Lanka time (`features/seasonal/new-year.ts`). The designer's README said 1–3 January; the owner asked for a week. It switches itself off with no deploy.
2. **The designer's pop-up, used as supplied** (`NewYearPopup.tsx` + CSS module, `fireworks.ts`, pictures in `public/new-year/`). Only the fonts (the site's Cormorant Garamond and Montserrat variables) and the window changed. It is a native modal `<dialog>`, shown once per browser (localStorage `sl-new-year-2027`), on storefront pages only: not checkout or admin.
3. **Fireworks are drawn on two canvases** (behind the card and inside the picture), with no new dependency. They launch for 12 seconds, then fade out, and stop at once when the pop-up closes.
4. **Accessibility (WCAG 2.2):** visitors whose device asks for reduced motion get the still picture. For everyone else, closing the pop-up stops the motion (2.2.2). Bursts only glow locally; the screen never flashes as a whole (2.3.1). There is no sound.
5. **Pop-ups never stack:** the home page pop-up still waits while the greeting is open (ADR 0035, 5a).
6. **The Christmas code is deleted:** snow, greeting, pictures and tests. Its `.gitleaksignore` entry stays, because the scan reads the old commit.

## Consequences
- No new routes, actions, tables, migrations, dependencies or Content Security Policy changes.
- Playwright marks the greeting as seen, so end-to-end tests and screenshots are unaffected.
- A visitor whose device clock is wrong sees the window by that clock.
- `TODO`: after 7 January, delete `features/seasonal`, `public/new-year`, its lines in the store layout, its test and the Playwright `storageState`.
