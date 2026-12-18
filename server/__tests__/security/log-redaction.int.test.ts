import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { runAction, type ActionRuntime } from "@/server/http/action";
import { customers, paymentAttempts } from "@/server/db/schema";
import type { AdminUserId } from "@/server/domain/ids";
import { testRequestContext } from "@/tests/setup/test-container";
import { RegisterInput } from "@/server/modules/customers";
import { createCheckoutHarness, type CheckoutHarness } from "@/server/modules/checkout/__tests__/checkout-harness";
import { signedNotify } from "@/server/modules/payments/__tests__/payments-harness";
import { PROOF_BYTES } from "@/server/modules/proofs/__tests__/proofs-harness";
import { TEST_PAYHERE_CONFIG } from "@/tests/setup/test-container";
import { PRODUCTION_STEPS } from "@/shared/schemas/orders";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { outbox } from "@/server/db/schema";
import { outboxTokenContext } from "@/server/lib/outbox/outbox";

// Prompt 15 task 6: run the real flow (sign-up with an OTP, a failed login, checkout, a signed
// PayHere notify, design, proof, approval, production, shipping, and the notification jobs) with
// the log captured, then assert that no line holds personal data, a token, a signature or a
// signed-URL query. The MemoryLogger applies the same redaction as the production JsonLogger.

let testDb: TestDb;
let h: CheckoutHarness;

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  h = await createCheckoutHarness(testDb.db);
});

const NEW_EMAIL = "sachini.fernando@example.test";
const CARD_HOLDER = "SACHINI FERNANDO";
const PAYHERE_CUSTOMER_TOKEN = "pht_7f3a9c1e5b2d4f6a8c0e";

/** Sign-up, a wrong code, the right code, then a failed login: returns the OTP and session token. */
async function signUpFlow(): Promise<{ code: string; session: string }> {
  const anon = testRequestContext(undefined, { ip: "198.51.100.20" });
  const input = RegisterInput.parse({
    fullName: "Sachini Fernando", email: NEW_EMAIL, password: "Frames-for-Amma-2026",
    line1: "7, Lake Drive", city: "Kandy", district: "Kandy", postalCode: "20000", acceptTerms: "on",
  });
  const { pendingTicket } = await h.c.customers.registration.register(anon, input);
  const message = h.c.ports.email.sent.filter((m) => m.to === NEW_EMAIL).at(-1);
  const code = message?.subject.slice(-6) ?? "";
  await h.c.customers.registration.verifyEmail(anon, pendingTicket, code === "000000" ? "111111" : "000000").catch(() => undefined);
  const { sessionToken } = await h.c.customers.registration.verifyEmail(anon, pendingTicket, code);
  await h.c.customers.auth.login(anon, { email: NEW_EMAIL, password: "not-the-password-123" }).catch(() => undefined);
  return { code, session: sessionToken };
}

/** Checkout by card, PayHere notify, design, proof, approval, production and shipping. Returns the proof token. */
async function orderFlow(): Promise<{ orderNumber: string; proofToken: string; md5sig: string }> {
  const owner = testRequestContext({ type: "admin", id: (await h.f.makeAdmin({ role: "owner" })).id as AdminUserId, role: "owner" });
  const designer = testRequestContext({ type: "admin", id: (await h.f.makeAdmin({ role: "designer" })).id as AdminUserId, role: "designer" });

  const { orderNumber } = await h.c.checkout.orders.createOrder(h.rc, h.input([await h.line()], { paymentMethod: "card" }), h.cart);
  const [order] = await h.orders();
  if (!order) throw new Error("no order");
  const [attempt] = await testDb.db.select().from(paymentAttempts).where(eq(paymentAttempts.orderId, order.id));
  if (!attempt) throw new Error("no payment attempt");
  const form = signedNotify({
    orderId: attempt.payhereOrderId, amount: attempt.amountStr, statusCode: "2",
    extra: { card_holder_name: CARD_HOLDER, card_no: "************4242", customer_token: PAYHERE_CUSTOMER_TOKEN },
  });
  await h.c.payments.notify.handle(testRequestContext({ type: "payhere" }), form);

  await h.c.orders.workflow.startDesign(designer, { orderId: order.id });
  const proofUpload = await h.f.makeUpload({ purpose: "proof", ownerType: "order", ownerRef: order.id });
  await h.c.ports.storage.put({ bucket: "private", key: proofUpload.key }, PROOF_BYTES, { contentType: "image/jpeg" });
  const sent = await h.c.proofs.sending.send(designer, { orderId: order.id, uploadId: proofUpload.id, channel: "email", message: "Hi! Here's your proof." });
  // Read the raw token now: the outbox job clears the encrypted copy once the email is sent.
  const [message] = await testDb.db.select().from(outbox).where(eq(outbox.dedupeKey, `proof.sent:${sent.proofId}`));
  const enc = message?.payload["tokenEnc"];
  const proofToken = typeof enc === "string" ? await h.c.ports.secretBox.decrypt(enc, outboxTokenContext("proof.sent", sent.proofId)) : "";
  await h.c.proofs.decisions.decideForOrder(h.rc, { number: orderNumber, decision: "approved" });
  for (const step of PRODUCTION_STEPS) await h.c.orders.workflow.toggleProductionCheck(designer, { orderId: order.id, step, done: true });
  await h.c.orders.shipping.ship(owner, { orderId: order.id, courier: "Domex", tracking: "DX123456", notifyCustomer: true });
  await h.c.jobs.runner.runJob("outbox");

  return { orderNumber, proofToken, md5sig: form.get("md5sig") ?? "" };
}

function runtime(): ActionRuntime {
  const headers = new Headers({ origin: "http://localhost:3000" });
  const jar = { get: () => undefined, set: () => undefined, clear: () => undefined };
  return { headers, cookie: jar, createContainer: () => h.c, resolveActor: async () => h.rc.actor };
}

const Anything = z.object({ value: z.string().max(200) }).strict();

function form(value: string): FormData {
  const data = new FormData();
  data.append("value", value);
  return data;
}

/**
 * Failures through the real action choke point, where most log lines come from: a wrong password,
 * a checkout the service rejects, a failed database query (whose message lists the bound
 * parameters), and an unexpected error whose message and cause carry personal data.
 */
async function failurePaths(customerEmail: string): Promise<void> {
  const run = (name: string, handler: (value: string) => Promise<unknown>) =>
    runAction(runtime(), { name, schema: Anything, auth: "public", handler: async (_ctx, input) => handler(input.value) }, form(customerEmail));
  await run("customer.login", (email) => h.c.customers.auth.login(h.rc, { email, password: "wrong-password-123" }));
  await run("checkout.createOrder", async () => h.c.checkout.orders.createOrder(h.rc, h.input([await h.line()], { phone: "077 123 456", contactName: "Nimali Perera" }), h.cart));
  // A bug that hits a database constraint: Drizzle's error message lists every bound parameter.
  await run("orders.import", async () => h.f.makeOrder({ contactName: "Nimali Perera", phone: "0771234567", address: "45/2, Temple Road" }));
  await run("orders.notify", async (email) => {
    throw new Error(`SMTP refused for ${email} on 077 123 4567`, { cause: { email, phone: "+94771234567", address: "45/2, Temple Road" } });
  });
}

describe("log redaction across a full checkout-to-ship run", () => {
  it("never writes personal data, tokens, signatures or signed-URL queries to the log", async () => {
    const { code, session } = await signUpFlow();
    const { proofToken, md5sig } = await orderFlow();
    const [customer] = await testDb.db.select().from(customers).where(eq(customers.id, h.customerId));
    await failurePaths(customer?.email ?? "");
    const lines = h.c.ports.log.entries.map((entry) => JSON.stringify(entry));

    // The flow really ran and logged, failures included (otherwise "no leaks" would prove nothing).
    expect(lines.length).toBeGreaterThan(5);
    expect(lines.some((line) => line.includes('"event":"action.failed"'))).toBe(true);
    expect(code).toMatch(/^\d{6}$/);
    expect(proofToken).toHaveLength(43);

    const forbidden: Record<string, string> = {
      "sign-up email": NEW_EMAIL,
      "sign-up name": "Sachini Fernando",
      "sign-up street": "7, Lake Drive",
      "OTP code": code,
      "session token": session,
      "checkout customer email": customer?.email ?? "missing",
      "checkout contact name": "Nimali Perera",
      "phone as typed": "077 123 4567",
      "phone in E.164": "+94771234567",
      "phone, local": "0771234567",
      "street address": "45/2, Temple Road",
      "street address, as typed in an error": "Temple Road",
      "personalisation text": "Nimali & Kasun",
      "PayHere md5sig": md5sig,
      "PayHere merchant secret": TEST_PAYHERE_CONFIG.merchantSecret,
      "PayHere card holder": CARD_HOLDER,
      "PayHere customer token": PAYHERE_CUSTOMER_TOKEN,
      "proof token": proofToken,
    };
    for (const [what, value] of Object.entries(forbidden)) {
      const leak = lines.find((line) => line.includes(value));
      expect(leak, `${what} leaked into the log: ${leak ?? ""}`).toBeUndefined();
    }
  });

  it("never logs a signed-URL query (R2 presigned GET/PUT)", async () => {
    await orderFlow();
    const lines = h.c.ports.log.entries.map((entry) => JSON.stringify(entry));
    for (const marker of ["X-Amz-Signature=", "X-Amz-Credential=", "X-Amz-Security-Token="]) {
      const leak = lines.find((line) => new RegExp(`${marker}(?!\\[redacted\\])`, "u").test(line));
      expect(leak, `signed URL leaked: ${leak ?? ""}`).toBeUndefined();
    }
  });
});
