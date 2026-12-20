import "server-only";
import { renderEmail, type Block, type RenderedEmail } from "@/server/modules/notifications";
import { CAMPAIGN_INFO, type CampaignContent } from "@/shared/schemas/marketing";

const WHY = "Secret Life · Personalised photo frames, made in Sri Lanka. You get this email because you asked for our offers and news.";

/** The owner's words in the shop's email frame, with the unsubscribe link every copy must carry. */
export function campaignEmail(c: CampaignContent, v: { readonly appUrl: string; readonly imageUrl: string | null; readonly unsubscribeUrl: string }): RenderedEmail {
  const paragraphs = c.body.split(/\n\s*\n/).map((text): Block => ({ kind: "p", text }));
  const blocks: Block[] = [
    { kind: "heading", text: c.heading },
    ...paragraphs,
    { kind: "button", label: c.buttonLabel, href: `${v.appUrl}${CAMPAIGN_INFO[c.kind].path}` },
  ];
  // Local development may serve images from a relative path, which no inbox could load.
  if (v.imageUrl?.startsWith("https://")) blocks.unshift({ kind: "image", src: v.imageUrl });
  return renderEmail(c.subject, blocks, WHY, v.unsubscribeUrl);
}
