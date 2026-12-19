"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCart } from "@/features/cart";

const LINKS = [
  { href: "/account", label: "Overview" },
  { href: "/account/orders", label: "My orders" },
  { href: "/account/profile", label: "Profile" },
  { href: "/account/addresses", label: "Addresses" },
  { href: "/account/security", label: "Security" },
  { href: "/account/privacy", label: "Privacy" },
] as const;

const isCurrent = (pathname: string, href: string) => (href === "/account" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`));

/** Section links for the account area, with sign out at the end. */
export function AccountNav({ logoutAction }: { logoutAction: () => Promise<void> }) {
  const pathname = usePathname();
  const { clear } = useCart();
  const link = "block border-b-2 py-2 text-xs uppercase tracking-[0.2em] md:border-b-0 md:border-l-2 md:py-2.5 md:pl-4";
  return (
    <nav aria-label="Account">
      <ul className="flex gap-5 overflow-x-auto md:flex-col md:gap-0">
        {LINKS.map(({ href, label }) => {
          const current = isCurrent(pathname, href);
          return (
            <li key={href} className="shrink-0">
              <Link href={href} aria-current={current ? "page" : undefined}
                className={`${link} ${current ? "border-ink text-ink" : "border-transparent text-neutral-600 hover:text-ink"}`}>{label}</Link>
            </li>
          );
        })}
        <li className="shrink-0">
          <form action={logoutAction} onSubmit={clear}>
            <button type="submit" className={`${link} border-transparent text-neutral-600 hover:text-ink`}>Sign out</button>
          </form>
        </li>
      </ul>
    </nav>
  );
}
