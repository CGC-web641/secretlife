"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Menu, Search, ShoppingBag, X } from "lucide-react";
import { Logo } from "@/components/ui/Logo";
import { useCart } from "@/features/cart";
import { AccountMenu } from "@/features/customer-auth";

export interface NavLink {
  readonly label: string;
  readonly href: string;
}

/**
 * The main menu: New Arrivals, then the categories the owner made visible (in their order), then
 * Special Offers. Built from the same visible-category list as the home page, so hiding an occasion
 * in the admin takes it out of the header too.
 */
export function storeNav(categories: readonly { readonly name: string; readonly slug: string }[]): NavLink[] {
  return [
    { label: "New Arrivals", href: "/collections/new-arrivals" },
    ...categories.map((c) => ({ label: c.name, href: `/collections/${c.slug}` })),
    { label: "Special Offers", href: "/collections/special-offers" },
  ];
}

const iconBtn = "grid h-10 w-10 place-items-center";

/**
 * Transparent over the hero on the home page only. On every other page (incl. product pages)
 * the header is solid white from the very top, so it is always visible. This avoids the
 * Yarn & Darn issue where the nav disappears over the white product panel.
 */
interface HeaderProps {
  readonly nav?: readonly NavLink[];
  readonly logoutAction?: () => Promise<void>;
}

export function Header({ nav = storeNav([]), logoutAction }: HeaderProps = {}) {
  const pathname = usePathname();
  const overlayCapable = pathname === "/";
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const { count, setOpen: openCart } = useCart();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Mobile menu: Esc closes it, and the page behind does not scroll while it is open.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = overflow; };
  }, [open]);

  const transparent = overlayCapable && !scrolled && !open;
  const tone = transparent ? "text-white" : "text-ink";

  return (
    <header className={`${overlayCapable ? (scrolled ? "fixed top-0" : "absolute top-10") : "sticky top-0"} inset-x-0 z-40 transition-colors duration-300 ${transparent ? "bg-transparent" : "border-b border-neutral-200 bg-white/95 backdrop-blur"}`}>
      <div className={`mx-auto grid max-w-7xl grid-cols-[1fr_auto_1fr] items-center px-2 md:px-8 ${overlayCapable && scrolled ? "py-2" : "py-4"} transition-all`}>
        <div className={`flex items-center ${tone}`}>
          <button className={`${iconBtn} md:hidden`} onClick={() => setOpen(!open)} aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} aria-controls="mobile-nav">
            {open ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
        <div className="flex justify-center"><Logo light={transparent} /></div>
        <div className={`flex items-center justify-end gap-1 md:gap-3 ${tone}`}>
          <div className="hidden md:block"><AccountMenu className={iconBtn} {...(logoutAction ? { logoutAction } : {})} /></div>
          <button aria-label="Search" className={iconBtn}><Search size={20} strokeWidth={1.5} /></button>
          <button aria-label={`Cart, ${count} item${count === 1 ? "" : "s"}`} onClick={() => openCart(true)} className={`${iconBtn} relative`}>
            <ShoppingBag size={20} strokeWidth={1.5} />
            {count > 0 && <span className="absolute right-0.5 top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-blush-deep px-1 text-[10px] text-white">{count}</span>}
          </button>
        </div>
      </div>
      <nav aria-label="Main" className={`hidden md:block ${tone}`}>
        <ul className="flex flex-wrap justify-center gap-x-8 pb-4 text-[12px] uppercase tracking-[0.2em]">
          {nav.map((n) => (
            <li key={n.href}>
              <Link href={n.href} aria-current={pathname === n.href ? "page" : undefined} className={`border-b pb-1 hover:border-current ${pathname === n.href ? "border-current" : "border-transparent"}`}>{n.label}</Link>
            </li>
          ))}
        </ul>
      </nav>
      {open && (
        <nav id="mobile-nav" aria-label="Mobile" className="max-h-[calc(100dvh-4rem)] overflow-y-auto border-t border-neutral-200 bg-white md:hidden">
          <ul className="flex flex-col px-6 py-4">
            {nav.map((n) => (
              <li key={n.href}><Link onClick={() => setOpen(false)} href={n.href} aria-current={pathname === n.href ? "page" : undefined} className="block py-3 text-sm uppercase tracking-[0.2em]">{n.label}</Link></li>
            ))}
            <li className="mt-2 border-t border-neutral-200 pt-2"><Link onClick={() => setOpen(false)} href="/account" className="block py-3 text-sm uppercase tracking-[0.2em]">My account</Link></li>
          </ul>
        </nav>
      )}
    </header>
  );
}
