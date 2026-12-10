"use client";
import { useEffect, useEffectEvent, useRef } from "react";

/**
 * Shared behaviour for modals, drawers and lightboxes while they are open:
 * - Esc closes them
 * - focus moves into the dialog, and back to the element that opened it on close
 * - the page behind does not scroll
 * Attach the returned ref to the dialog element and give that element tabIndex={-1}.
 */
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
