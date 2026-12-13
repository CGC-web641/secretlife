"use client";
import { useEffect, useEffectEvent, useRef } from "react";

/**
 * Shared behaviour for modals, drawers and lightboxes while they are open:
 * - Esc closes them
 * - focus moves into the dialog, stays inside it (Tab and Shift+Tab wrap), and goes back to the
 *   element that opened it on close
 * - the page behind does not scroll
 * Attach the returned ref to the dialog element and give that element tabIndex={-1}.
 */
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Keeps keyboard focus inside `container`: Tab from the last element goes to the first, and back. */
function trapTab(container: HTMLElement, e: KeyboardEvent): void {
  const items = [...container.querySelectorAll<HTMLElement>(FOCUSABLE)];
  const first = items[0];
  const last = items.at(-1);
  if (!first || !last) return e.preventDefault();
  const active = document.activeElement;
  const outside = !container.contains(active);
  if (e.shiftKey && (active === first || active === container || outside)) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && (active === last || outside)) {
    e.preventDefault();
    first.focus();
  }
}

export function useDismiss<T extends HTMLElement>(open: boolean, onClose: () => void) {
  const ref = useRef<T>(null);
  const close = useEffectEvent(onClose);

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    ref.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
      } else if (e.key === "Tab" && ref.current) {
        trapTab(ref.current, e);
      }
    };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      opener?.focus?.({ preventScroll: true });
    };
  }, [open]);

  return ref;
}
