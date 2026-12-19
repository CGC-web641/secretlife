"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Menu, MessageSquare, Search, ShoppingBag, X } from "lucide-react";
import { Logo } from "@/components/ui/Logo";
import { useCart } from "@/features/cart";
import { AccountMenu } from "@/features/customer-auth";
import { WHATSAPP_URL } from "@/lib/site";
import { SearchBar } from "./SearchBar";
import { OFFERS_PATH, storeNav, type NavLink } from "./store-nav";

const iconBtn = "grid h-11 w-11 place-items-center hover:text-burgundy";

interface HeaderProps {
  readonly nav?: readonly NavLink[];
  readonly whatsapp?: string;
  readonly logoutAction?: () => Promise<void>;
}

/**
 * Solid and sticky on every page: it takes its own space above the content, so it never covers the
 * home banner or a product page's panel.
 */
export function Header({ nav = storeNav([]), whatsapp = WHATSAPP_URL, logoutAction }: HeaderProps = {}) {
  const pathname = usePathname();
  const [panel, setPanel] = useState<"menu" | "search" | null>(null);
  const searchButton = useRef<HTMLButtonElement>(null);
  const { count, setOpen: openCart } = useCart();
  const menuOpen = panel === "menu";
  const closeMenu = () => setPanel(null);
  const toggle = (which: "menu" | "search") => setPanel((now) => (now === which ? null : which));

  // Mobile menu: Esc closes it, and the page behind does not scroll while it is open.
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setPanel(null);
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = overflow; };
  }, [menuOpen]);

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-paper text-ink">
      <div className="mx-auto grid max-w-7xl grid-cols-[1fr_auto_1fr] items-center px-2 py-2 md:px-10 md:pb-0 md:pt-[18px]">
        <div className="flex items-center">
          <button className={`${iconBtn} md:hidden`} onClick={() => toggle("menu")} aria-label={menuOpen ? "Close menu" : "Open menu"} aria-expanded={menuOpen} aria-controls="mobile-nav">
            {menuOpen ? <X size={22} strokeWidth={1.4} /> : <Menu size={22} strokeWidth={1.4} />}
          </button>
          <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="hidden min-h-11 items-center gap-2 text-xs tracking-[0.14em] text-stone hover:text-burgundy md:inline-flex"><MessageSquare size={16} strokeWidth={1.5} aria-hidden />WhatsApp us</a>
        </div>
        <Logo tagline />
        <div className="flex items-center justify-end md:gap-1.5">
          <button ref={searchButton} aria-label="Search products" aria-expanded={panel === "search"} aria-controls="site-search" onClick={() => toggle("search")} className={iconBtn}><Search size={20} strokeWidth={1.4} /></button>
          <div className="hidden md:block"><AccountMenu className={iconBtn} {...(logoutAction ? { logoutAction } : {})} /></div>
          <button aria-label={`Cart, ${count} item${count === 1 ? "" : "s"}`} onClick={() => openCart(true)} className={`${iconBtn} relative`}>
            <ShoppingBag size={20} strokeWidth={1.4} />
            {count > 0 && <span className="absolute right-0.5 top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-burgundy px-1 text-[10px] text-ivory">{count}</span>}
          </button>
        </div>
      </div>
      <nav aria-label="Main" className="hidden px-6 pb-2 pt-1.5 md:block">
        <ul className="flex flex-wrap justify-center gap-x-3.5 text-[10px] font-medium uppercase tracking-[0.1em] lg:gap-x-8 lg:text-xs lg:tracking-[0.2em] xl:gap-x-11 xl:tracking-[0.22em]">
          {nav.map((n) => (
            <li key={n.href}>
              <Link href={n.href} aria-current={pathname === n.href ? "page" : undefined}
                className={`inline-flex min-h-9 items-center underline-offset-8 hover:text-burgundy ${pathname === n.href ? "underline" : ""} ${n.href === OFFERS_PATH ? "text-burgundy" : ""}`}>{n.label}</Link>
            </li>
          ))}
        </ul>
      </nav>
      {panel === "search" && <SearchBar id="site-search" onClose={() => { setPanel(null); searchButton.current?.focus(); }} />}
      {menuOpen && <MobileNav nav={nav} pathname={pathname} onNavigate={closeMenu} />}
    </header>
  );
}

function MobileNav({ nav, pathname, onNavigate }: { nav: readonly NavLink[]; pathname: string; onNavigate: () => void }) {
  const item = "block py-3 text-[13px] font-medium uppercase tracking-[0.22em]";
  return (
    <nav id="mobile-nav" aria-label="Mobile" className="absolute inset-x-0 top-full max-h-[calc(100dvh-4rem)] overflow-y-auto border-y border-line bg-paper md:hidden">
      <ul className="flex flex-col px-6 py-4">
        {nav.map((n) => (
          <li key={n.href}><Link onClick={onNavigate} href={n.href} aria-current={pathname === n.href ? "page" : undefined} className={`${item} ${n.href === OFFERS_PATH ? "text-burgundy" : ""}`}>{n.label}</Link></li>
        ))}
        <li className="mt-2 border-t border-line pt-2"><Link onClick={onNavigate} href="/account" className={item}>My account</Link></li>
      </ul>
    </nav>
  );
}
