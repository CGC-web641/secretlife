import "server-only";
import { z } from "zod";
import { outboxTokenContext } from "@/server/lib/outbox/outbox";
import { emailChangedEmail, newsletterConfirmEmail, passwordChangedEmail } from "../templates/account";
import { alertEmail, deadlineDigestEmail, proofDecidedEmail, reviewPostedEmail, settlementSummaryEmail, slipSubmittedEmail, staffInviteEmail, staffPasswordResetEmail } from "../templates/staff";
import { defineMessage, type MessageEnv, type RecipientEnv } from "./definition";
import { OrderRef } from "./customer-messages";

// Studio notices (to the support inbox), staff sign-in links, account notices and owner alerts.

const toStudio = (_v: unknown, env: RecipientEnv): readonly string[] => [env.config.supportEmail];
const toAlerts = (_v: unknown, env: RecipientEnv): readonly string[] => (env.alertEmail ? [env.alertEmail] : []);
const withUrl = <P>(p: P, env: MessageEnv) => Promise.resolve({ ...p, appUrl: env.appUrl });

export const slipSubmitted = defineMessage({
  type: "payment.slip_submitted", audience: "staff",
  payload: OrderRef.extend({ uploadId: z.uuid() }),
  load: withUrl, recipients: toStudio, render: slipSubmittedEmail,
});

const ProofDecided = OrderRef.extend({ proofId: z.uuid(), version: z.number().int().positive() });

export const proofApproved = defineMessage({
  type: "proof.approved", audience: "staff",
  payload: ProofDecided,
  load: async (p, env) => ({ ...p, appUrl: env.appUrl, decision: "approved" as const, note: null }),
  recipients: toStudio, render: proofDecidedEmail,
});

export const proofChangesRequested = defineMessage({
  type: "proof.changes_requested", audience: "staff",
  payload: ProofDecided,
  load: async (p, env) => ({ ...p, appUrl: env.appUrl, decision: "changes_requested" as const, note: await env.proofs.decisionNote(env.db, p.proofId) }),
  recipients: toStudio, render: proofDecidedEmail,
});

/** A new product review (reviews module), to the studio inbox. */
export const reviewPosted = defineMessage({
  type: "review.posted", audience: "staff",
  payload: z.object({ reviewId: z.uuid(), rating: z.number().int().min(1).max(5) }),
  load: withUrl, recipients: toStudio, render: reviewPostedEmail,
});

/** Staff sign-in links: the token is encrypted in the payload, decrypted only here, then redacted. */
function staffLink(type: "admin.invite" | "admin.password_reset", path: "invite" | "reset") {
  return async (p: { readonly userId: string; readonly tokenEnc: string }, env: MessageEnv) => {
    const user = await env.staff.contact(env.db, p.userId);
    if (!user) return null;
    const token = await env.secretBox.decrypt(p.tokenEnc, outboxTokenContext(type, p.userId));
    return { email: user.email, name: user.name, link: `${env.appUrl}/admin/${path}/${token}` };
  };
}
const StaffLink = z.object({ userId: z.uuid(), tokenEnc: z.string().min(1) });

export const adminInvite = defineMessage({
  type: "admin.invite", audience: "admin_user", redact: ["tokenEnc"],
  payload: StaffLink, load: staffLink("admin.invite", "invite"), recipients: (v) => [v.email], render: staffInviteEmail,
});

export const adminPasswordReset = defineMessage({
  type: "admin.password_reset", audience: "admin_user", redact: ["tokenEnc"],
  payload: StaffLink, load: staffLink("admin.password_reset", "reset"), recipients: (v) => [v.email], render: staffPasswordResetEmail,
});

/** Customer account notices are security messages: sent at once, even at night. */
export const accountEmailChanged = defineMessage({
  type: "account.email_changed", audience: "customer", urgent: true, redact: ["previousEmailEnc"],
  payload: z.object({ customerId: z.uuid(), previousEmailEnc: z.string().min(1) }),
  load: async (p, env) => ({ appUrl: env.appUrl, to: await env.secretBox.decrypt(p.previousEmailEnc, outboxTokenContext("account.email_changed", p.customerId)) }),
  recipients: (v) => [v.to], render: emailChangedEmail,
});

export const accountPasswordChanged = defineMessage({
  type: "account.password_changed", audience: "customer", urgent: true,
  payload: z.object({ customerId: z.uuid() }),
  load: async (p, env) => {
    const customer = await env.customers.contact(env.db, p.customerId);
    return customer && { appUrl: env.appUrl, to: customer.email, firstName: customer.fullName.split(/\s+/)[0] ?? customer.fullName };
  },
  recipients: (v) => [v.to], render: passwordChangedEmail,
});

/** The person is waiting for it after pressing Subscribe, so it goes at once. Null once confirmed. */
export const newsletterConfirm = defineMessage({
  type: "newsletter.confirm", audience: "customer", urgent: true,
  payload: z.object({ subscriberId: z.uuid() }),
  load: (p, env) => env.newsletter.confirmation(env.db, p.subscriberId),
  recipients: (v) => [v.email], render: newsletterConfirmEmail,
});

/** Owner alerts: a short fact and an admin link, no personal data beyond the order number. */
function alertMessage<P>(type: string, payload: z.ZodType<P>, describe: (p: P) => { readonly title: string; readonly facts: string; readonly path: string }) {
  return defineMessage({
    type, audience: "alert", payload,
    load: async (p: P, env: MessageEnv) => ({ ...describe(p), appUrl: env.appUrl }),
    recipients: toAlerts, render: alertEmail,
  });
}

export const loginFailuresAlert = alertMessage("security.login_failures", z.object({ failures: z.number().int().positive() }), (p) => ({
  title: "Repeated failed staff sign-ins",
  facts: `${p.failures} failed sign-in attempts were made on one staff account. The account is temporarily locked. Check the audit log for details.`,
  path: "/admin/settings/security",
}));

export const paymentReviewAlert = alertMessage("alert.payment_review", OrderRef.extend({ reason: z.string().min(1).max(80) }), (p) => ({
  title: `Payment needs review: order #${p.number}`,
  facts: `Order #${p.number} was flagged for review (${p.reason}). Check the payment panel before doing anything else with this order.`,
  path: `/admin/orders?q=${encodeURIComponent(p.number)}`,
}));

export const extraRevisionAlert = alertMessage("alert.proof_extra_revision", OrderRef.extend({ proofId: z.uuid(), version: z.number().int().positive() }), (p) => ({
  title: `Extra revision requested: order #${p.number}`,
  facts: `The customer asked for changes to proof version ${p.version} of order #${p.number}, beyond the free revisions. Decide whether to charge for it.`,
  path: `/admin/orders?q=${encodeURIComponent(p.number)}`,
}));

export const outboxDeadAlert = alertMessage("alert.outbox_dead", z.object({ messageId: z.uuid(), messageType: z.string().min(1).max(80) }), (p) => ({
  title: "A message couldn't be sent",
  facts: `A "${p.messageType}" message failed 6 times and was given up. You can retry it from Messages.`,
  path: "/admin/messages?status=dead",
}));

/** A CSP violation type seen for the first time (prompt 15, SEC-3.3). Directive and blocked host only. */
export const cspNewDirectiveAlert = alertMessage("alert.csp_new_directive", z.object({ directive: z.string().min(1).max(80), blockedHost: z.string().max(120) }), (p) => ({
  title: "New kind of Content Security Policy report",
  facts: `Browsers reported a "${p.directive}" violation for the first time${p.blockedHost ? ` (blocked: ${p.blockedHost})` : ""}. If the site still works, this is likely a browser extension; if not, the policy may need a new source before it is enforced.`,
  path: "/admin/settings#security",
}));

/** Rate-limit rejections above the flood threshold (prompt 17 step 5). Counts only. */
export const floodAlert = alertMessage("security.flood", z.object({ rejected: z.number().int().positive(), minutes: z.number().int().positive() }), (p) => ({
  title: "Possible bot flood",
  facts: `${p.rejected} requests were rate-limited in the last ${p.minutes} minutes. Check Cloudflare → Security → Events and add a WAF rule for the pattern you see.`,
  path: "/admin",
}));

/** Unusually many sign-in code emails (prompt 17 step 5): OTP abuse burns the email quota. */
export const otpSpikeAlert = alertMessage("security.otp_spike", z.object({ sent: z.number().int().positive(), minutes: z.number().int().positive() }), (p) => ({
  title: "Spike in sign-in code emails",
  facts: `${p.sent} verification and reset codes were emailed in the last ${p.minutes} minutes. Check the email provider's sending graph and Cloudflare → Security → Events.`,
  path: "/admin",
}));

/** The daily list of orders close to their occasion date (the deadline job). Order numbers only. */
export const deadlineDigest = defineMessage({
  type: "alert.deadline_digest", audience: "alert",
  payload: z.object({
    date: z.iso.date(),
    orders: z.array(z.object({ number: z.string().min(1).max(40), neededBy: z.iso.date(), daysLeft: z.number().int(), stage: z.string().min(1).max(40) })).min(1).max(50),
  }),
  load: async (p, env: MessageEnv) => ({ ...p, appUrl: env.appUrl }),
  recipients: toAlerts, render: deadlineDigestEmail,
});

/** The weekly card-payment list for comparing with PayHere's settlements (TODO(payhere-docs)). */
export const settlementSummary = defineMessage({
  type: "alert.settlement_summary", audience: "alert",
  payload: z.object({
    from: z.iso.date(), to: z.iso.date(), payments: z.number().int().nonnegative(), totalCents: z.number().int().nonnegative(), truncated: z.boolean(),
    lines: z.array(z.object({ payhereOrderId: z.string().min(1).max(40), amountCents: z.number().int().positive() })).max(200),
  }),
  load: async (p) => p,
  recipients: toAlerts, render: settlementSummaryEmail,
});

export const OTHER_MESSAGES = [
  slipSubmitted, proofApproved, proofChangesRequested, reviewPosted, adminInvite, adminPasswordReset, accountEmailChanged, accountPasswordChanged, newsletterConfirm,
  loginFailuresAlert, paymentReviewAlert, extraRevisionAlert, outboxDeadAlert, deadlineDigest, settlementSummary,
  cspNewDirectiveAlert, floodAlert, otpSpikeAlert,
] as const;
