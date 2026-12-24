/**
 * Someone is typing, has the cart, a menu or another pop-up open, or is in another tab. Pop-ups
 * wait while this is true, so two of them never open over each other.
 */
export const isPageBusy = (): boolean =>
  document.hidden
  || document.activeElement?.closest('input, textarea, select, [role="dialog"]') != null
  || document.querySelector('[role="dialog"][aria-modal="true"]') !== null
  || document.querySelector('header [aria-expanded="true"]') !== null;
