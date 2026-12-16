import { Sidebar, MobileNav } from "@/components/layout/AdminSidebar";
import { AdminAccountMenu } from "@/features/admin-auth";
import { requireAdminPage } from "@/server/http/next-admin";
import { logoutAction } from "../(auth)/actions";

/**
 * Signed-in staff area. The redirect to the login page here is for convenience only: every page
 * calls requireAdminPage itself and every service method authorizes again.
 */
export default async function AdminPanelLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdminPage();
  return (
    <div className="min-h-screen bg-neutral-50">
      <Sidebar role={admin.role} />
      <div className="lg:pl-60">
        <MobileNav role={admin.role} />
        <header className="flex items-center justify-end gap-3 border-b bg-white px-4 py-2 sm:px-6">
          <AdminAccountMenu name={admin.name} role={admin.role} logoutAction={logoutAction} />
        </header>
        <main className="mx-auto max-w-7xl p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
