"use client";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, X } from "lucide-react";
import { useDismiss } from "@/components/ui/useDismiss";
import { CAMPAIGN_INFO } from "@/shared/schemas/marketing";
import type { PromoPopupDto } from "@/shared/schemas/settings";
import { PopupProducts, type PopupProduct } from "./PopupProducts";

const SEEN_KEY = "secretlife:popup-seen";
/** Long enough for the page itself to load and be seen first. */
const DELAY_MS = 4000;

const MAX_REMEMBERED = 100;

/** Everything this browser has been shown. Empty when storage is blocked: the pop-up then shows once per visit to the page. */
function seen(): readonly string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(SEEN_KEY) ?? "[]");
    return Array.isArray(saved) ? saved.filter((v) => typeof v === "string") : [];
  } catch {
    return [];
  }
}
function remember(news: readonly string[]): void {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify([...new Set([...news, ...seen()])].slice(0, MAX_REMEMBERED)));
  } catch {
    // Blocked or full: nothing else depends on it.
  }
}

/** What is announced, one key each: a new product, a new discount or a new picture is news to everyone. */
const newsOf = ({ kind, picture }: PromoPopupDto, products: readonly PopupProduct[]): readonly string[] =>
  picture ? [`${kind}:${picture.id}`] : products.map((p) => (kind === "special_offers" ? `${kind}:${p.id}:${p.discountPct ?? 0}` : `${kind}:${p.id}`));

/** Someone is typing, has the cart or a menu open, or is in another tab. */
const isBusy = (): boolean =>
  document.hidden || document.activeElement?.closest('input, textarea, select, [role="dialog"]') != null || document.querySelector('header [aria-expanded="true"]') !== null;

/** The announcement over the home page: the new or discounted products (or the owner's picture) and one button. Shown once, until there is news. */
export function PromoPopup({ popup, products }: { popup: PromoPopupDto; products: readonly PopupProduct[] }) {
  const { kind, picture, buttonLabel, note } = popup;
  const news = newsOf(popup, products).join(" ");
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const dialog = useDismiss<HTMLDivElement>(open, close);
  useEffect(() => {
    const keys = news.split(" ");
    const known = seen();
    if (keys.every((key) => known.includes(key))) return;
    const timer = setInterval(() => {
      if (isBusy()) return; // Tries again after the same wait.
      clearInterval(timer);
      remember(keys);
      setOpen(true);
    }, DELAY_MS);
    return () => clearInterval(timer);
  }, [news]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/50 p-4" onClick={close}>
      <div ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-label={CAMPAIGN_INFO[kind].label} onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-[354px] overflow-hidden rounded-2xl bg-white text-ink shadow-2xl outline-none motion-safe:animate-popup-in">
        <div className="relative">
          {picture
            ? <div className="relative aspect-[4/5] max-h-[calc(100dvh-9rem)] min-h-40 w-full bg-sand"><Image src={picture.url} alt={picture.alt} fill sizes="354px" className="object-cover" /></div>
            : <PopupProducts title={CAMPAIGN_INFO[kind].label} products={products} onOpen={close} />}
          <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-white to-transparent" />
        </div>
        <div className="px-4 pb-4 text-center">
          <Link href={CAMPAIGN_INFO[kind].path} onClick={close} className="flex min-h-11 items-center justify-center gap-2 rounded-lg bg-ink px-4 py-2 text-sm font-semibold text-ivory transition hover:bg-burgundy">{buttonLabel} <ArrowRight size={16} aria-hidden /></Link>
          {note && <p className="mt-3 text-[11px] uppercase tracking-[0.06em] text-stone">{note}</p>}
        </div>
        <button type="button" onClick={close} aria-label="Close" className="absolute right-2 top-2 grid h-10 w-10 place-items-center"><span className="grid h-7 w-7 place-items-center rounded-full bg-ink/80 text-white"><X size={15} aria-hidden /></span></button>
      </div>
    </div>
  );
}
