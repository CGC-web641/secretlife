import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/admin";
import { StaffManager } from "@/features/admin-auth";
import { loadAsAdmin, requireAdminPage } from "@/server/http/next-admin";
import { changeRoleAction, disableUserAction, inviteUserAction } from "../actions";

export const metadata: Metadata = { title: "Staff" };

export default async function StaffSettingsPage() {
  const admin = await requireAdminPage(["owner"]);
  const staff = await loadAsAdmin((container, rc) => container.auth.directory.listUsers(rc));
  return (
    <>
      <PageHeader title="Staff" subtitle="Invite staff, change roles and disable accounts. Owners only." />
      <StaffManager staff={staff} currentUserId={admin.id} inviteAction={inviteUserAction} roleAction={changeRoleAction} disableAction={disableUserAction} />
    </>
  );
}
