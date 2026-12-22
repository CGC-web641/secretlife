import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/admin";
import { CatalogImageUpload } from "@/features/catalog-admin";
import { CampaignsArea } from "@/features/marketing";
import { loadAsAdmin, requireAdminPage } from "@/server/http/next-admin";
import { sendCampaignAction, stopCampaignAction, testCampaignAction } from "./actions";

export const metadata: Metadata = { title: "Emails" };

const ACTIONS = { test: testCampaignAction, send: sendCampaignAction, stop: stopCampaignAction };

export default async function EmailsPage() {
  await requireAdminPage(["owner"]);
  const { overview, library } = await loadAsAdmin(async (container, rc) => ({
    overview: await container.marketing.campaigns.overview(rc),
    library: await container.catalog.products.imageLibrary(rc),
  }));
  return (
    <>
      <PageHeader title="Emails" subtitle="Write to your subscribers about special offers and new arrivals. Owners only." />
      <CampaignsArea overview={overview} library={library} imageUpload={<CatalogImageUpload purpose="category_image" />} actions={ACTIONS} />
    </>
  );
}
