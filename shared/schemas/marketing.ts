import { z } from "zod";

// Newsletter sign-up and marketing campaigns (ADR 0030). Client-safe.

export const SubscribeInput = z.strictObject({
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address.").max(254)),
  /** Honeypot: hidden from people, so only bots fill it in. */
  website: z.string().max(200).optional(),
});
export type SubscribeInput = z.input<typeof SubscribeInput>;

/** A signed link from one of our emails (confirm or unsubscribe). */
export const NewsletterTokenInput = z.strictObject({ token: z.string().min(1).max(200) });

export const CAMPAIGN_KINDS = ["special_offers", "new_arrivals"] as const;
export type CampaignKind = (typeof CAMPAIGN_KINDS)[number];

export interface CampaignInfo {
  readonly label: string;
  /** Where the email's button leads. */
  readonly path: string;
  readonly subject: string;
  readonly heading: string;
  readonly buttonLabel: string;
}
/** What each kind of campaign is called, and the words its form starts with. */
export const CAMPAIGN_INFO: Readonly<Record<CampaignKind, CampaignInfo>> = {
  special_offers: { label: "Special offers", path: "/collections/special-offers", subject: "Special offers at Secret Life", heading: "Special offers", buttonLabel: "Shop the offers" },
  new_arrivals: { label: "New arrivals", path: "/collections/new-arrivals", subject: "New arrivals at Secret Life", heading: "Just landed", buttonLabel: "See what's new" },
};

const words = (max: number, what: string) => z.string().trim().min(1, `Enter ${what}.`).max(max, `Use at most ${max} characters.`);

export const CampaignContent = z.strictObject({
  kind: z.enum(CAMPAIGN_KINDS),
  subject: words(70, "a subject"),
  heading: words(80, "a heading"),
  body: words(2000, "a message"),
  buttonLabel: words(30, "a button label"),
  /** A catalogue image, or null for none. */
  imageUploadId: z.uuid("Choose an image from the library.").nullable(),
});
export type CampaignContent = z.output<typeof CampaignContent>;

/** `id` is made by the form, so sending the same form twice can't email everyone twice. */
export const SendCampaignInput = z.strictObject({ id: z.uuid(), content: CampaignContent });
export type SendCampaignInput = z.input<typeof SendCampaignInput>;
export const StopCampaignInput = z.strictObject({ id: z.uuid() });
export type StopCampaignInput = z.input<typeof StopCampaignInput>;

export interface CampaignDto {
  readonly id: string;
  readonly kind: CampaignKind;
  readonly subject: string;
  readonly recipients: number;
  readonly sent: number;
  readonly createdAt: string;
  readonly stopped: boolean;
}

export interface MarketingOverviewDto {
  /** Everyone a campaign would reach now, each address once. */
  readonly audience: number;
  /** Confirmed newsletter subscribers. */
  readonly subscribers: number;
  /** The owner's limit on campaign emails per 24 hours. */
  readonly dailyLimit: number;
  readonly campaigns: readonly CampaignDto[];
}
