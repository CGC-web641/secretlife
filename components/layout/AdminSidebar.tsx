"use client";
import Link from "next/link";
import { Wordmark } from "@/components/ui/Logo";
import { usePathname } from "next/navigation";
import { LayoutDashboard, FolderTree, Frame, SlidersHorizontal, PackageCheck, ExternalLink, UserRound, Star, Mail, Settings } from "lucide-react";

const items = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard },
  { href: "/admin/orders", label: "Orders", icon: PackageCheck },
  { href: "/admin/products", label: "Frames & Wall Art", icon: Frame },
  { href: "/admin/categories", label: "Categories", icon: FolderTree },
  { href: "/admin/options", label: "Sizes & Frames", icon: SlidersHorizontal },
  { href: "/admin/customers", label: "Customers", icon: UserRound, ownerOnly: true },
  { href: "/admin/reviews", label: "Reviews", icon: Star, ownerOnly: true },
  { href: "/admin/emails", label: "Emails", icon: Mail, ownerOnly: true },
  { href: "/admin/settings", label: "Settings", icon: Settings },
];

type NavItem = (typeof items)[number];
/** Designers never see the customer list or marketing emails (the page and service refuse them too). */
const visibleTo = (role: "owner" | "designer") => (item: NavItem): boolean => role === "owner" || !("ownerOnly" in item);

export function Sidebar({ role }: { role: "owner" | "designer" }) {
  const path = usePathname();
  return (
    <aside className="fixed inset-y-0 left-0 hidden w-60 flex-col bg-ink text-white lg:flex">
      <div className="px-6 py-6 border-b border-white/10">
        <p><span className="sr-only">Secret Life</span><Wordmark className="text-[15px]" /></p>
        <p className="mt-2 text-[10px] uppercase tracking-[0.3em] text-white/70">Vendor portal</p>
      </div>
      <nav aria-label="Vendor portal" className="flex-1 space-y-1 px-3 py-5">
        {items.filter(visibleTo(role)).map(({ href, label, icon: Icon }) => {
          const active = href === "/admin" ? path === href : path.startsWith(href);
          return (
            <Link key={href} href={href} aria-current={active ? "page" : undefined} className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition ${active ? "bg-white/10 text-white" : "text-white/70 hover:bg-white/5 hover:text-white"}`}>
              <Icon size={18} strokeWidth={1.75} />{label}
              {active && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-blush" />}
            </Link>
          );
        })}
      </nav>
      <Link href="/" target="_blank" className="m-3 flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm text-white/70 hover:text-white"><ExternalLink size={16} /> View store<span className="sr-only"> (opens in a new tab)</span></Link>
    </aside>
  );
}

export function MobileNav({ role }: { role: "owner" | "designer" }) {
  const path = usePathname();
  return (
    <nav aria-label="Vendor portal" className="sticky top-0 z-20 flex gap-1 overflow-x-auto bg-ink px-3 py-2 lg:hidden">
      {items.filter(visibleTo(role)).map(({ href, label }) => {
        const active = href === "/admin" ? path === href : path.startsWith(href);
        return <Link key={href} href={href} aria-current={active ? "page" : undefined} className={`whitespace-nowrap rounded-md px-3 py-3 text-xs ${active ? "bg-white text-ink" : "text-white/80"}`}>{label}</Link>;
      })}
    </nav>
  );
}
