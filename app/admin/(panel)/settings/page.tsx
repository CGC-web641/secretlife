import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/admin";
import { STEP_LABELS } from "@/features/orders";
import { CatalogImageUpload } from "@/features/catalog-admin";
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
  const { view, library } = await loadAsAdmin(async (container, rc) => ({
    view: await container.settings.store.editView(rc),
    library: await container.catalog.products.imageLibrary(rc),
  }));
  return (
    <>
      <PageHeader title="Settings" subtitle="Store details, home page, checkout, studio rules and notifications. Every change is recorded in the audit log." />
      <SettingsArea view={view} library={library} imageUpload={<CatalogImageUpload purpose="category_image" disabled={false} />} save={updateSettingsSectionAction} />
    </>
  );
}
