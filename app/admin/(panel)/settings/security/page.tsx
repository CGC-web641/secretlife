import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/admin";
import { SessionsList } from "@/features/admin-auth";
import { loadAsAdmin } from "@/server/http/next-admin";
import { logoutAllAction, revokeSessionAction } from "../actions";

export const metadata: Metadata = { title: "Security" };

export default async function SecuritySettingsPage() {
  const sessions = await loadAsAdmin((container, rc, raw) => container.auth.sessions.listSessions(rc, raw));
  return (
    <>
      <PageHeader title="Security" subtitle="Devices signed in to your staff account." />
      <SessionsList sessions={sessions} revokeAction={revokeSessionAction} logoutAllAction={logoutAllAction} />
    </>
  );
}
