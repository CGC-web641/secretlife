import type { Metadata } from "next";
import { Bell } from "lucide-react";
import { Sidebar, MobileNav } from "@/components/admin/Sidebar";

export const metadata: Metadata = { title: "Vendor Portal", robots: { index: false, follow: false } };

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-neutral-50">
      <Sidebar />
      <div className="lg:pl-60">
        <MobileNav />
        <header className="flex items-center justify-end gap-3 border-b bg-white px-4 py-2 sm:px-6">
          <button aria-label="Notifications (new)" className="relative grid h-10 w-10 place-items-center rounded-lg text-neutral-600 hover:bg-neutral-100"><Bell size={18} /><span className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full bg-blush" aria-hidden /></button>
          <div className="flex items-center gap-2"><div className="grid h-8 w-8 place-items-center rounded-full bg-blush-soft text-xs font-semibold text-blush-deep">SL</div><span className="text-sm">Store owner</span></div>
        </header>
        <main className="mx-auto max-w-7xl p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
