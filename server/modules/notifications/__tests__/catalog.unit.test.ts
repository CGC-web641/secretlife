import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { JOB_MESSAGE_TYPES, MESSAGE_CATALOG } from "../catalog";
import * as messages from "../catalog";
import type { RecipientEnv } from "../catalog/definition";

// Prompt 11: every message the code queues has a catalogue definition (or is a job's), and each
// definition's payload schema and recipient resolver behave.

const ROOT = join(process.cwd(), "server");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "__tests__" ? [] : sourceFiles(path);
    return name.endsWith(".ts") && !name.endsWith(".test.ts") ? [path] : [];
  });
}

/** Every outbox type literal in the code: `{ type: "x.y", payload… }`, `proof.${decision}`, staff link types. */
function enqueuedTypes(): Set<string> {
  const found = new Set<string>();
  for (const file of sourceFiles(ROOT)) {
    const code = readFileSync(file, "utf8");
    for (const m of code.matchAll(/type:\s*"([a-z_]+\.[a-z_.]+)",\s*payload/g)) found.add(m[1] ?? "");
    for (const m of code.matchAll(/issueLink\([^)]*"([a-z_]+\.[a-z_]+)"\)/g)) found.add(m[1] ?? "");
    if (code.includes("type: `proof.${decision}`")) ["proof.approved", "proof.changes_requested"].forEach((t) => found.add(t));
  }
  return found;
}

const ENV: RecipientEnv = {
  alertEmail: "alerts@secretlife.test",
  config: { supportEmail: "studio@secretlife.test", whatsappNumber: "+94770000000", googleReviewUrl: null, quietHoursEnabled: true, bankDetails: { bank: "B", branch: "Br", accountName: "A", accountNumber: "1" } },
};
const ID = "00000000-0000-4000-8000-000000000001";
const ORDER = { orderId: ID, number: "SL2051" };
const notice = { order: { contactEmail: "nethmi@example.com" } };

describe("message catalogue", () => {
  it("covers every type the code enqueues, and the scan finds them", () => {
    const types = enqueuedTypes();
    expect(types.size).toBeGreaterThanOrEqual(15);
    const known = new Set([...MESSAGE_CATALOG.types(), ...JOB_MESSAGE_TYPES]);
    expect([...types].filter((type) => !known.has(type))).toEqual([]);
  });

  it("has no cash-on-delivery message", () => {
    expect(MESSAGE_CATALOG.types().filter((t) => /cod/.test(t))).toEqual([]);
  });

  it.each([
    [messages.orderReceived, { ...ORDER, method: "bank" }, { ...ORDER, method: "cod" }],
    [messages.paymentSucceeded, { ...ORDER, method: "card" }, { ...ORDER }],
    [messages.paymentFailed, { ...ORDER, statusCode: -2 }, { ...ORDER, statusCode: "x" }],
    [messages.paymentRefunded, { ...ORDER, amountCents: 100 }, { ...ORDER, amountCents: 0 }],
    [messages.proofSent, { ...ORDER, proofId: ID, version: 1, channel: "email", tokenEnc: "v1.x" }, { ...ORDER, proofId: ID, version: 1, channel: "sms", tokenEnc: "v1.x" }],
    [messages.orderShipped, { ...ORDER, courier: "Koombiyo", tracking: "KB123456" }, { ...ORDER, courier: "" , tracking: "KB1" }],
    [messages.orderCancelled, { ...ORDER, refundSuggested: true }, { orderId: "nope", number: "SL1", refundSuggested: true }],
    [messages.reviewRequest, ORDER, { number: "SL1" }],
    [messages.slipSubmitted, { ...ORDER, uploadId: ID }, ORDER],
    [messages.reviewPosted, { reviewId: ID, rating: 5 }, { reviewId: ID, rating: 6 }],
    [messages.proofApproved, { ...ORDER, proofId: ID, version: 2 }, { ...ORDER, proofId: ID, version: 0 }],
    [messages.adminInvite, { userId: ID, tokenEnc: "v1.x" }, { userId: ID }],
    [messages.accountEmailChanged, { customerId: ID, previousEmailEnc: "v1.x" }, { customerId: "x" }],
    [messages.accountPasswordChanged, { customerId: ID }, {}],
    [messages.loginFailuresAlert, { failures: 10 }, { failures: -1 }],
    [messages.paymentReviewAlert, { ...ORDER, reason: "amount_mismatch" }, ORDER],
    [messages.outboxDeadAlert, { messageId: ID, messageType: "order.shipped" }, { messageId: ID }],
  ] as const)("%# payload schema accepts a valid payload and rejects an invalid one", (entry, valid, invalid) => {
    expect(entry.accepts(valid)).toBe(true);
    expect(entry.accepts(invalid)).toBe(false);
  });

  it("addresses customer order messages to the order's email", () => {
    for (const entry of [messages.orderShipped, messages.paymentFailed, messages.proofReminder, messages.orderCancelled]) {
      expect(entry.definition.recipients(notice as never, ENV)).toEqual(["nethmi@example.com"]);
    }
  });

  it("addresses studio notices to the support inbox and alerts to ADMIN_ALERT_EMAIL", () => {
    expect(messages.slipSubmitted.definition.recipients({} as never, ENV)).toEqual(["studio@secretlife.test"]);
    expect(messages.proofApproved.definition.recipients({} as never, ENV)).toEqual(["studio@secretlife.test"]);
    expect(messages.paymentReviewAlert.definition.recipients({} as never, ENV)).toEqual(["alerts@secretlife.test"]);
    expect(messages.paymentReviewAlert.definition.recipients({} as never, { ...ENV, alertEmail: null })).toEqual([]);
  });

  it("addresses staff links and account notices to the person they're about", () => {
    expect(messages.adminInvite.definition.recipients({ email: "kasun@secretlife.lk", name: "K", link: "https://x" }, ENV)).toEqual(["kasun@secretlife.lk"]);
    expect(messages.accountEmailChanged.definition.recipients({ appUrl: "https://x", to: "old@example.com" }, ENV)).toEqual(["old@example.com"]);
  });

  it("exempts payments, order received, account security and the newsletter confirmation from quiet hours, and only those customer messages", () => {
    const urgent = MESSAGE_CATALOG.types().filter((t) => MESSAGE_CATALOG.get(t)?.audience === "customer" && MESSAGE_CATALOG.get(t)?.urgent).sort();
    expect(urgent).toEqual(["account.email_changed", "account.password_changed", "newsletter.confirm", "order.received", "payment.failed", "payment.refunded", "payment.succeeded"]);
  });

  it("redacts the secrets it carries", () => {
    expect(messages.proofSent.redact).toEqual(["tokenEnc"]);
    expect(messages.adminInvite.redact).toEqual(["tokenEnc"]);
    expect(messages.adminPasswordReset.redact).toEqual(["tokenEnc"]);
    expect(messages.accountEmailChanged.redact).toEqual(["previousEmailEnc"]);
  });
});
