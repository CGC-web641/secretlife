"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Menu, Search, ShoppingBag, User, X } from "lucide-react";
import { Logo } from "./Logo";
import { useCart } from "./CartProvider";

export const NAV = [
  { label: "New Arrivals", href: "/collections/new-arrivals" },
  { label: "Birthday", href: "/collections/birthday" },
  { label: "Anniversary", href: "/collections/anniversary" },
  { label: "Graduation", href: "/collections/graduation" },
  { label: "Wedding", href: "/collections/wedding" },
  { label: "Wall Art", href: "/collections/wall-art" },
  { label: "Special Offers", href: "/collections/special-offers" },
];

/**
 * Transparent over the hero on the home page only. On every other page (incl. product pages)
 * the header is solid white from the very top, so it is always visible — this fixes the
 * Yarn & Darn issue where the nav disappears over the white product panel.
 */
export function Header() {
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

  const transparent = overlayCapable && !scrolled && !open;
  const tone = transparent ? "text-white" : "text-ink";

  return (
    <header className={`${overlayCapable ? (scrolled ? "fixed top-0" : "absolute top-10") : "sticky top-0"} inset-x-0 z-40 transition-colors duration-300 ${transparent ? "bg-transparent" : "bg-white/95 backdrop-blur border-b border-neutral-200"}`}>
      <div className={`mx-auto grid max-w-7xl grid-cols-3 items-center px-4 md:px-8 ${scrolled ? "py-3" : "py-5"} transition-all`}>
        <div className={`flex items-center gap-4 ${tone}`}>
          <button className="md:hidden" onClick={() => setOpen(!open)} aria-label="Menu">{open ? <X size={22} /> : <Menu size={22} />}</button>
        </div>
        <div className="flex justify-center"><Logo light={transparent} /></div>
        <div className={`flex items-center justify-end gap-5 ${tone}`}>
          <button aria-label="Account" className="hidden md:block"><User size={20} strokeWidth={1.5} /></button>
          <button aria-label="Search"><Search size={20} strokeWidth={1.5} /></button>
          <button aria-label={`Cart, ${count} items`} onClick={() => openCart(true)} className="relative">
            <ShoppingBag size={20} strokeWidth={1.5} />
            {count > 0 && <span className="absolute -right-2 -top-2 grid h-4 w-4 place-items-center rounded-full bg-blush text-[10px] text-white">{count}</span>}
          </button>
        </div>
      </div>
      <nav aria-label="Main" className={`hidden md:block ${tone}`}>
        <ul className={`flex justify-center gap-8 pb-4 text-[12px] uppercase tracking-[0.2em]`}>
          {NAV.map((n) => (
            <li key={n.href}>
              <Link href={n.href} className={`pb-1 border-b border-transparent hover:border-current ${pathname === n.href ? "border-current" : ""}`}>{n.label}</Link>
            </li>
          ))}
        </ul>
      </nav>
      {open && (
        <nav aria-label="Mobile" className="md:hidden border-t border-neutral-200 bg-white">
          <ul className="flex flex-col px-6 py-4">
            {NAV.map((n) => (
              <li key={n.href}><Link onClick={() => setOpen(false)} href={n.href} className="block py-3 text-sm uppercase tracking-[0.2em]">{n.label}</Link></li>
            ))}
          </ul>
        </nav>
      )}
    </header>
  );
}
