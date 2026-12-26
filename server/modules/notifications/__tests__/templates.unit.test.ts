import { describe, expect, it } from "vitest";
import { alreadyRegisteredEmail, emailChangedEmail, otpEmail, passwordChangedEmail } from "../templates/account";
import {
  orderCancelledEmail, orderReadyEmail, orderReceivedEmail, orderShippedEmail, paymentFailedEmail, paymentRefundedEmail, paymentSucceededEmail,
  proofReminderEmail, proofSentEmail, reviewRequestEmail, type CustomerView,
} from "../templates/customer";
import { checkedHref, cleanSubject, escapeHtml, renderEmail, type RenderedEmail } from "../templates/email";
import { alertEmail, proofDecidedEmail, reviewPostedEmail, slipSubmittedEmail, staffInviteEmail, staffPasswordResetEmail, staffPaymentEmail } from "../templates/staff";

const APP = "https://www.secretlife.lk";
const BANK = { bank: "Commercial Bank", branch: "Nugegoda", accountName: "Secret Life (Pvt) Ltd", accountNumber: "1234567890" };

function view(overrides: Partial<CustomerView["order"]> = {}): CustomerView {
  return {
    appUrl: APP,
    order: {
      id: "00000000-0000-4000-8000-000000000001", number: "SL2051", contactName: "Nethmi Perera", contactEmail: "nethmi@example.com",
      paymentMethod: "card", totalCents: 419_000, items: [{ productName: "Classic Frame", qty: 1 }],
      shipment: { courier: "Koombiyo", tracking: "KB123456", trackingUrl: "https://koombiyo.example/track?no=KB123456" }, ...overrides,
    },
  };
}

const TEMPLATES: Readonly<Record<string, () => RenderedEmail>> = {
  "order.received (card)": () => orderReceivedEmail({ ...view(), bank: BANK }),
  "order.received (bank)": () => orderReceivedEmail({ ...view({ paymentMethod: "bank" }), bank: BANK }),
  "payment.succeeded": () => paymentSucceededEmail(view()),
  "payment.failed": () => paymentFailedEmail(view()),
  "payment.refunded": () => paymentRefundedEmail({ ...view(), amountCents: 50_000 }),
  "proof.sent": () => proofSentEmail({ ...view(), version: 2, proofUrl: `${APP}/proof/abc` }),
  "proof.reminder": () => proofReminderEmail(view()),
  "order.ready_to_ship": () => orderReadyEmail(view()),
  "order.shipped": () => orderShippedEmail(view()),
  "order.cancelled": () => orderCancelledEmail({ ...view(), refundSuggested: true }),
  "review.request": () => reviewRequestEmail({ ...view(), reviewUrl: "https://g.page/r/secretlife/review" }),
  "payment.succeeded (studio)": () => staffPaymentEmail({ appUrl: APP, number: "SL2051", method: "card" }),
  "payment.slip_submitted": () => slipSubmittedEmail({ appUrl: APP, number: "SL2051" }),
  "review.posted": () => reviewPostedEmail({ appUrl: APP, rating: 4 }),
  "proof.changes_requested": () => proofDecidedEmail({ appUrl: APP, number: "SL2051", version: 1, decision: "changes_requested", note: "Bigger names please" }),
  "admin.invite": () => staffInviteEmail({ name: "Kasun", link: `${APP}/admin/invite/abc` }),
  "admin.password_reset": () => staffPasswordResetEmail({ name: "Kasun", link: `${APP}/admin/reset/abc` }),
  "account.email_changed": () => emailChangedEmail({ appUrl: APP }),
  "account.password_changed": () => passwordChangedEmail({ appUrl: APP, firstName: "Nethmi" }),
  "account.already_registered": () => alreadyRegisteredEmail(APP),
  otp: () => otpEmail("verify_email", "123456"),
  alert: () => alertEmail({ appUrl: APP, title: "Payment needs review: order #SL2051", facts: "Flagged (amount_mismatch).", path: "/admin/orders?q=SL2051" }),
};

describe("email templates", () => {
  it.each(Object.keys(TEMPLATES))("%s matches its snapshot (HTML and text)", (name) => {
    expect(TEMPLATES[name]?.()).toMatchSnapshot();
  });

  it.each(Object.keys(TEMPLATES))("%s has a text version, a short one-line subject and only absolute https links", (name) => {
    const email = TEMPLATES[name]?.() as RenderedEmail;
    expect(email.text.trim().length).toBeGreaterThan(20);
    expect(email.subject.length).toBeLessThanOrEqual(70);
    expect(email.subject).not.toMatch(/[\r\n]/);
    const hrefs = [...email.html.matchAll(/href="([^"]*)"/g)].map((m) => m[1] ?? "");
    for (const href of hrefs) expect(href).toMatch(/^https:\/\//);
    for (const url of email.text.match(/https?:\/\/\S+/g) ?? []) expect(url).toMatch(/^https:\/\//);
  });

  it.each(Object.keys(TEMPLATES))("%s has no images and no photo or storage URLs", (name) => {
    const email = TEMPLATES[name]?.() as RenderedEmail;
    expect(email.html).not.toMatch(/<img|r2\.cloudflarestorage|memory:\/\/|\/uploads\//i);
  });

  it("escapes customer-controlled values (<script>, quotes, &)", () => {
    const email = orderShippedEmail(view({ contactName: `<script>alert("x")</script>&'Co' Perera`, shipment: { courier: `Dom"ex<b>`, tracking: "KB&1", trackingUrl: null } }));
    // The greeting uses the first word of the name only, so the attack sits in that word.
    expect(email.html).not.toContain("<script>");
    expect(email.html).toContain("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;&amp;&#39;Co&#39;");
    expect(email.html).toContain("Dom&quot;ex&lt;b&gt;");
    expect(email.html).toContain("KB&amp;1");
  });

  it("escapes the customer's change note in the studio email", () => {
    const email = proofDecidedEmail({ appUrl: APP, number: "SL2051", version: 1, decision: "changes_requested", note: `<img src=x onerror="steal()">` });
    expect(email.html).not.toContain("<img");
    expect(email.html).toContain("&lt;img src=x onerror=&quot;steal()&quot;&gt;");
  });

  it("strips CR/LF (header injection) from subjects and cuts them at 70 characters", () => {
    expect(cleanSubject("Order\r\nBcc: victim@example.com")).toBe("Order Bcc: victim@example.com");
    expect(cleanSubject(`Hello\u0000${"x".repeat(100)}`)).toHaveLength(70);
    const email = renderEmail(`Order #SL1\r\nX-Evil: 1`, [{ kind: "p", text: "Hi" }]);
    expect(email.subject).toBe("Order #SL1 X-Evil: 1");
  });

  it("refuses relative, javascript: and plain-http links (http only for localhost development)", () => {
    expect(() => checkedHref("/account")).toThrow();
    expect(() => checkedHref("javascript:alert(1)")).toThrow();
    expect(() => checkedHref("http://secretlife.lk/x")).toThrow();
    expect(checkedHref("http://localhost:3000/account")).toBe("http://localhost:3000/account");
  });

  it("escapes every HTML-special character", () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;");
  });

  it("shows bank transfer details and the slip upload link for bank orders", () => {
    const email = orderReceivedEmail({ ...view({ paymentMethod: "bank" }), bank: BANK });
    expect(email.text).toContain("Account number: 1234567890");
    expect(email.text).toContain("Reference: SL2051");
    expect(email.text).toContain(`Upload your bank slip: ${APP}/account/orders/SL2051`);
  });
});
