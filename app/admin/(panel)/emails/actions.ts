"use server";
import { performAction } from "@/server/http/next-admin";
import type { ActionResult } from "@/shared/action-result";
import { CampaignContent, SendCampaignInput, StopCampaignInput, type CampaignDto } from "@/shared/schemas/marketing";

// Marketing emails (ADR 0030). Staff session required; the service allows the owner only.

/** Emails one copy to the signed-in owner. */
export async function testCampaignAction(input: unknown): Promise<ActionResult<void>> {
  return performAction({
    name: "campaign.test", edge: "write", schema: CampaignContent, auth: "staff",
    handler: ({ container, rc }, data) => container.marketing.campaigns.sendTest(rc, data),
  }, input);
}

/** Queues the campaign for everyone on the list. */
export async function sendCampaignAction(input: unknown): Promise<ActionResult<CampaignDto>> {
  return performAction({
    name: "campaign.send", edge: "write", schema: SendCampaignInput, auth: "staff",
    handler: ({ container, rc }, data) => container.marketing.campaigns.send(rc, data),
  }, input);
}

export async function stopCampaignAction(input: unknown): Promise<ActionResult<CampaignDto>> {
  return performAction({
    name: "campaign.stop", schema: StopCampaignInput, auth: "staff",
    handler: ({ container, rc }, data) => container.marketing.campaigns.stop(rc, data),
  }, input);
}
