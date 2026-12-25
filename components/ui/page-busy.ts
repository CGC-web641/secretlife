/**
 * A modal dialog that is open now: an open native <dialog>, or an ARIA one. Some stay in the page
 * while closed (the cart drawer is always there, made `inert` until it opens), so a dialog inside
 * an inert element doesn't count.
 */
const hasOpenModal = (): boolean =>
  document.querySelector("dialog[open]") !== null
  || [...document.querySelectorAll('[role="dialog"][aria-modal="true"]')].some((dialog) => dialog.closest("[inert]") === null);

/** Focus is in a field or a dialog that is in use (not inside a closed, inert part of the page). */
function isFocusBusy(): boolean {
  const focused = document.activeElement;
  return focused?.closest("[inert]") == null && focused?.closest('input, textarea, select, dialog[open], [role="dialog"]') != null;
}

/**
 * Someone is typing, has the cart, a menu or another pop-up open, or is in another tab. Pop-ups
 * wait while this is true, so two of them never open over each other.
 */
export const isPageBusy = (): boolean =>
  document.hidden
  || isFocusBusy()
  || hasOpenModal()
  || document.querySelector('header [aria-expanded="true"]') !== null;
