import type { Metadata } from "next";
import Link from "next/link";
import { Lock } from "lucide-react";
import { Logo } from "@/components/store/Logo";

export const metadata: Metadata = { title: "Checkout", robots: { index: false, follow: false } };

export default function CheckoutLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-white">
      <header className="border-b">
        <div className="mx-auto grid max-w-6xl grid-cols-3 items-center px-4 py-5 md:px-8">
          <Link href="/" className="text-xs uppercase tracking-[0.2em] text-neutral-500 hover:text-ink">← Continue shopping</Link>
          <div className="flex justify-center"><Logo /></div>
          <p className="flex items-center justify-end gap-2 text-xs uppercase tracking-[0.2em] text-neutral-500"><Lock size={14} /> Secure checkout</p>
        </div>
      </header>
      {children}
    </div>
  );
}
