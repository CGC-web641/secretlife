import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/admin";
import { JobsPanel } from "@/features/jobs";
import { loadAsAdmin, requireAdminPage } from "@/server/http/next-admin";
import { runJobAction } from "../actions";

export const metadata: Metadata = { title: "Scheduled jobs" };

export default async function JobsPage() {
  await requireAdminPage(["owner"]);
  const initial = await loadAsAdmin((container, rc) => container.jobs.admin.overview(rc));
  return (
    <>
      <PageHeader title="Scheduled jobs" subtitle="Background work the shop runs on a timer: emails, payment checks, expiry, reminders and data clean-up. Owners only." />
      <JobsPanel initial={initial} run={runJobAction} />
    </>
  );
}
