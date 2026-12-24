"use client";
import { useEffect, useState } from "react";
import { Gift, X } from "lucide-react";
import { isPageBusy } from "@/components/ui/page-busy";
import { useDismiss } from "@/components/ui/useDismiss";
import { GREETING_SEEN_KEY, isChristmasSeason, readFlag, writeFlag } from "../christmas";

/** Shorter than the home page pop-up's wait, so the greeting comes first and that one waits for it. */
const DELAY_MS = 1500;

/** "Happy Christmas", once per visitor, on any storefront page until the end of 28 December (ADR 0035). */
export function ChristmasGreeting() {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const dialog = useDismiss<HTMLDivElement>(open, close);

  useEffect(() => {
    if (!isChristmasSeason(Date.now()) || readFlag(GREETING_SEEN_KEY)) return undefined;
    const timer = setInterval(() => {
      if (isPageBusy()) return; // Tries again after the same wait.
      clearInterval(timer);
      writeFlag(GREETING_SEEN_KEY, true);
      setOpen(true);
    }, DELAY_MS);
    return () => clearInterval(timer);
  }, []);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/50 p-4" onClick={close}>
      <div ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="christmas-title" onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-[354px] overflow-hidden rounded-2xl bg-white text-center text-ink shadow-2xl outline-none motion-safe:animate-popup-in">
        <div className="bg-burgundy px-6 pb-6 pt-8 text-ivory">
          <Gift size={34} aria-hidden className="mx-auto" />
          <h2 id="christmas-title" className="mt-3 h-display text-3xl">Happy Christmas!</h2>
        </div>
        <div className="px-6 pb-6 pt-5">
          <p className="text-sm leading-6 text-stone">From all of us at Secret Life, thank you for letting us frame your memories this year. Wishing you and your loved ones a joyful Christmas.</p>
          <button type="button" onClick={close} className="mt-5 flex min-h-11 w-full items-center justify-center rounded-lg bg-ink px-4 py-2 text-sm font-semibold text-ivory transition hover:bg-burgundy">Thank you</button>
        </div>
        <button type="button" onClick={close} aria-label="Close" className="absolute right-2 top-2 grid h-10 w-10 place-items-center"><span className="grid h-7 w-7 place-items-center rounded-full bg-black/30 text-white"><X size={15} aria-hidden /></span></button>
      </div>
    </div>
  );
}
