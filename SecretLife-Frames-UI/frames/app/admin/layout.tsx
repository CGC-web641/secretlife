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
        <div className="flex items-center justify-end gap-4 border-b bg-white px-6 py-3">
          <button aria-label="Notifications" className="relative text-neutral-500"><Bell size={18} /><span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-blush" /></button>
          <div className="flex items-center gap-2"><div className="grid h-8 w-8 place-items-center rounded-full bg-blush-soft text-xs font-semibold text-blush-deep">SL</div><span className="text-sm">Store owner</span></div>
        </div>
        <div className="mx-auto max-w-7xl p-6">{children}</div>
      </div>
    </div>
  );
}
