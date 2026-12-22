import "server-only";
import { sql } from "drizzle-orm";
import { check, index, integer, pgEnum, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { createdAt, id, isLowerCase, lengthBetween, timestamptz, updatedAt } from "./columns";
import { uploads } from "./media";

// Marketing email (ADR 0030). Newsletter sign-ups are separate from customer accounts; a customer's
// own opt-in stays in `consents`. Campaign emails go to both, once per address.

export const newsletterSubscribers = pgTable(
  "newsletter_subscribers",
  {
    id: id(),
    email: text("email").notNull(),
    /** The wording agreed to (shared/legal), kept as evidence of consent. */
    consentVersion: text("consent_version").notNull(),
    consentWording: text("consent_wording").notNull(),
    /** The newest sign-up request. The confirmation link is bound to it. */
    requestedAt: timestamptz("requested_at").notNull(),
    /** Set when the link in the confirmation email is used. Nothing is sent before that. */
    confirmedAt: timestamptz("confirmed_at"),
    unsubscribedAt: timestamptz("unsubscribed_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("newsletter_subscribers_email_uq").on(t.email),
    index("newsletter_subscribers_active_idx").on(t.id).where(sql`${t.confirmedAt} is not null and ${t.unsubscribedAt} is null`),
    index("newsletter_subscribers_unconfirmed_idx").on(t.requestedAt).where(sql`${t.confirmedAt} is null`),
    check("newsletter_subscribers_email_lower", isLowerCase(t.email)),
  ],
);

export const campaignKindEnum = pgEnum("campaign_kind", ["special_offers", "new_arrivals"]);

export const emailCampaigns = pgTable(
  "email_campaigns",
  {
    id: id(),
    kind: campaignKindEnum("kind").notNull(),
    subject: text("subject").notNull(),
    heading: text("heading").notNull(),
    body: text("body").notNull(),
    buttonLabel: text("button_label").notNull(),
    imageUploadId: uuid("image_upload_id").references(() => uploads.id, { onDelete: "set null" }),
    /** People it was queued for, and how many of those emails have gone out. */
    recipients: integer("recipients").notNull(),
    sent: integer("sent").notNull(),
    createdBy: text("created_by"),
    createdAt: createdAt(),
    stoppedAt: timestamptz("stopped_at"),
  },
  (t) => [
    index("email_campaigns_created_idx").on(t.createdAt, t.id),
    check("email_campaigns_subject_length", lengthBetween(t.subject, 1, 70)),
    check("email_campaigns_heading_length", lengthBetween(t.heading, 1, 80)),
    check("email_campaigns_body_length", lengthBetween(t.body, 1, 2000)),
    check("email_campaigns_button_length", lengthBetween(t.buttonLabel, 1, 30)),
    check("email_campaigns_counts", sql`${t.recipients} > 0 and ${t.sent} >= 0`),
  ],
);
