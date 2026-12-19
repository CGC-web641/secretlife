"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { User } from "lucide-react";
import { useCart } from "@/features/cart";

/** What `/api/account/me` returns: never more than the header needs. */
export type AccountSummary = { readonly signedIn: false } | { readonly signedIn: true; readonly firstName: string };

const SIGNED_OUT: AccountSummary = { signedIn: false };

function isSummary(value: unknown): value is AccountSummary {
  if (typeof value !== "object" || value === null || !("signedIn" in value)) return false;
  if (value.signedIn === false) return true;
  return value.signedIn === true && "firstName" in value && typeof value.firstName === "string";
}

/**
 * Asks the server who is signed in, after the page has loaded. The storefront pages stay
 * static and cacheable; only this small no-store request reads the session cookie.
 */
function useAccountSummary(pathname: string): AccountSummary {
  const [summary, setSummary] = useState<AccountSummary>(SIGNED_OUT);
  useEffect(() => {
    let live = true;
    fetch("/api/account/me", { credentials: "same-origin", cache: "no-store" })
      .then((response) => (response.ok ? response.json() : SIGNED_OUT))
      .then((data: unknown) => { if (live) setSummary(isSummary(data) ? data : SIGNED_OUT); })
      .catch(() => { if (live) setSummary(SIGNED_OUT); });
    return () => { live = false; };
  }, [pathname]);
  return summary;
}

/**
 * The header's account icon: a link to sign in, or a menu (My orders, Account, Sign out) when
 * signed in. Esc and clicking elsewhere close the menu; focus returns to the button.
 */
export function AccountMenu({ className, logoutAction }: { className: string; logoutAction?: () => Promise<void> }) {
  const pathname = usePathname();
  const summary = useAccountSummary(pathname);
  const { clear } = useCart();
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    const onClick = (event: MouseEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("mousedown", onClick); };
  }, [open]);

  if (!summary.signedIn) {
    return <Link href="/login" aria-label="Sign in" className={className}><User size={20} strokeWidth={1.5} aria-hidden /></Link>;
  }
  const item = "block px-4 py-3 text-left text-xs uppercase tracking-[0.2em] text-ink hover:bg-neutral-50";
  return (
    <div ref={root} className="relative">
      <button ref={button} type="button" aria-expanded={open} aria-controls={menuId} onClick={() => setOpen((v) => !v)}
        aria-label={`Account menu for ${summary.firstName}`} className={className}>
        <User size={20} strokeWidth={1.5} aria-hidden />
      </button>
      {open && (
        <div id={menuId} className="absolute right-0 top-full z-50 mt-2 w-52 border border-neutral-200 bg-white py-1 shadow-sm">
          <p className="px-4 py-2 text-xs text-neutral-600">Hello, {summary.firstName}</p>
          <ul>
            <li><Link href="/account/orders" onClick={() => setOpen(false)} className={item}>My orders</Link></li>
            <li><Link href="/account" onClick={() => setOpen(false)} className={item}>Account</Link></li>
            {logoutAction && (
              <li><form action={logoutAction} onSubmit={clear}><button type="submit" className={`${item} w-full`}>Sign out</button></form></li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
