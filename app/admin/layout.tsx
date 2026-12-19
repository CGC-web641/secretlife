import type { Metadata } from "next";
import { AdminPolicyReload } from "@/components/layout/AdminPolicyReload";

// Staff area. Never indexed, and links (invite and reset tokens) never leak through the Referer.
export const metadata: Metadata = {
  title: "Vendor Portal",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function AdminRootLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <AdminPolicyReload />
      {children}
    </>
  );
}
