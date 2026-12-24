# ADR 0035: Christmas snow and greeting

**Status:** accepted (2026-12-24) · Temporary: remove after 28 December 2026. Requested by the client.

## Context
For Christmas the owner wants snow falling on the site until 28 December, and a "Happy Christmas" message that pops up once for every visitor.

## Decision
1. **A fixed window, in code:** from 24 December 00:00 to the end of 28 December, Sri Lanka time (`features/seasonal/christmas.ts`). Both parts switch themselves off after it, with no deploy or setting needed. It is a one-off, so it isn't an admin setting.
2. **Storefront pages only** (`app/(store)/layout.tsx`). Checkout and the admin panel stay as they are, so nothing moves while people pay or work.
3. **Snow is a canvas drawn in the browser**, with no new dependency. It never catches a click, sits under dialogs and the cart drawer, has fewer flakes on phones, and pauses with the tab.
4. **Accessibility (WCAG 2.2):** visitors whose device asks for reduced motion get no snow. Everyone else gets a "Stop snow" button (2.2.2 Pause, Stop, Hide), and the choice is remembered in the browser.
5. **The greeting shows once per browser** (localStorage), 1.5 seconds after a storefront page opens. It is a proper dialog: Esc, focus trap, close button. The home page pop-up (ADR 0031) waits while any modal is open, so the two never stack.
6. **Server HTML has neither part.** The date, the motion setting and the visitor's choices are read in the browser, so cached pages stay the same for everyone.

## Consequences
- No new routes, actions, tables, migrations or dependencies.
- Playwright marks the greeting as seen and uses reduced motion, so end-to-end tests and screenshots are unaffected.
- A visitor whose device clock is wrong sees the season by that clock. That's acceptable for a decoration.
- `TODO`: delete `features/seasonal`, its two lines in the store layout and the Playwright `storageState` after 28 December.
