import type { Metadata } from "next";
import Link from "next/link";
import { Lock } from "lucide-react";
import { Logo } from "@/components/store/Logo";

export const metadata: Metadata = { title: "Checkout", robots: { index: false, follow: false } };

export default function CheckoutLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-white">
      <header className="border-b">
        <div className="mx-auto grid max-w-6xl grid-cols-[1fr_auto_1fr] items-center gap-2 px-4 py-4 md:px-8">
          <Link href="/" className="inline-flex min-h-10 items-center gap-1 text-xs uppercase tracking-[0.2em] text-neutral-700 hover:text-ink">← <span className="hidden sm:inline">Continue shopping</span><span className="sm:hidden">Shop</span></Link>
          <div className="flex justify-center"><Logo /></div>
          <p className="flex items-center justify-end gap-2 text-xs uppercase tracking-[0.2em] text-neutral-700"><Lock size={14} aria-hidden /> <span className="hidden sm:inline">Secure checkout</span><span className="sr-only sm:hidden">Secure checkout</span></p>
        </div>
      </header>
      <main>{children}</main>
    </div>
  );
}
