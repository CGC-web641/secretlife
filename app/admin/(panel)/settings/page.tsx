import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/admin";
import { STEP_LABELS } from "@/features/orders";
import { SettingsArea, StudioSettingsSummary } from "@/features/settings";
import { loadAsAdmin, requireAdminPage } from "@/server/http/next-admin";
import { updateSettingsSectionAction } from "./actions";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const admin = await requireAdminPage();
  if (admin.role !== "owner") {
    const view = await loadAsAdmin((container, rc) => container.settings.store.view(rc));
    return (
      <>
        <PageHeader title="Settings" subtitle="The studio rules you work by." />
        <StudioSettingsSummary view={view} stepLabels={STEP_LABELS} />
      </>
    );
  }
  const view = await loadAsAdmin((container, rc) => container.settings.store.editView(rc));
  return (
    <>
      <PageHeader title="Settings" subtitle="Store details, checkout, studio rules and notifications. Every change is recorded in the audit log." />
      <SettingsArea view={view} save={updateSettingsSectionAction} />
    </>
  );
}
