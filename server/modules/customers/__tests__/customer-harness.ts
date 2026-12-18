import { asc, eq } from "drizzle-orm";
import type { HumanVerifier } from "@/server/adapters/human-check/types";
import type { Db } from "@/server/db/client";
import { auditLog, customers, outbox } from "@/server/db/schema";
import type { CustomerId } from "@/server/domain/ids";
import type { Actor, RequestContext } from "@/server/domain/request-context";
import { RegisterInput } from "@/server/modules/customers";
import { createFactories, type Factories } from "@/tests/setup/factories";
import { createTestContainer, testRequestContext, type TestContainer } from "@/tests/setup/test-container";

export const CUSTOMER_PASSWORD = "Frames-for-Thaththa-2026";

export interface TestCustomer {
  readonly id: CustomerId;
  readonly email: string;
  readonly password: string;
}

export interface CustomerHarness {
  readonly c: TestContainer;
  readonly f: Factories;
  rc(actor?: Actor, overrides?: Partial<RequestContext>): RequestContext;
  customerRc(customer: TestCustomer, overrides?: Partial<RequestContext>): RequestContext;
  /** A customer with a real password hash (verified by default). */
  customer(options?: { verified?: boolean; status?: "active" | "disabled"; addresses?: number; email?: string }): Promise<TestCustomer>;
  /** A valid, parsed sign-up form; override any field. */
  registerInput(overrides?: Record<string, string>): RegisterInput;
  /** The code in the latest OTP email sent to `email` (throws when none was sent). */
  lastCode(email: string): string;
  /** Subjects of every email sent to `email`, oldest first. */
  subjectsTo(email: string): string[];
  /** Email + password login for a verified customer; returns the session cookie value. */
  signIn(customer: TestCustomer, rc?: RequestContext): Promise<string>;
  auditActions(): Promise<string[]>;
  outboxMessages(): Promise<{ type: string; payload: Record<string, unknown> }[]>;
  verifiedAt(id: CustomerId): Promise<Date | null>;
  /** The customer's table row (for factories such as makeOrder). */
  row(customer: TestCustomer): Promise<typeof customers.$inferSelect>;
}

export function createCustomerHarness(db: Db, options: { seed?: number; human?: HumanVerifier } = {}): CustomerHarness {
  const c = createTestContainer(db, { seed: options.seed ?? 77, ...(options.human ? { human: options.human } : {}) });
  const f = createFactories({ db, random: c.ports.random, clock: c.ports.clock });
  const rc = (actor?: Actor, overrides: Partial<RequestContext> = {}): RequestContext => testRequestContext(actor, overrides);
  let hash: Promise<string> | undefined;

  const sentTo = (email: string) => c.ports.email.sent.filter((message) => message.to === email);

  return {
    c,
    f,
    rc,
    customerRc: (customer, overrides = {}) => rc({ type: "customer", id: customer.id, verified: true }, overrides),
    async customer({ verified = true, status = "active", addresses = 1, email } = {}) {
      hash ??= c.ports.hasher.hash(CUSTOMER_PASSWORD);
      const row = await f.makeCustomer({ verified, addresses, status, passwordHash: await hash, ...(email ? { email } : {}) });
      return { id: row.id as CustomerId, email: row.email, password: CUSTOMER_PASSWORD };
    },
    registerInput(overrides = {}) {
      return RegisterInput.parse({
        fullName: "Nimali Perera", email: "nimali@example.test", password: CUSTOMER_PASSWORD,
        line1: "12, Temple Road", city: "Nugegoda", district: "Colombo", postalCode: "10250", acceptTerms: "on",
        ...overrides,
      });
    },
    lastCode(email) {
      const message = sentTo(email).filter((m) => m.subject.startsWith("Your Secret Life code: ")).at(-1);
      if (!message) throw new Error(`no code was sent to ${email}`);
      return message.subject.slice(-6);
    },
    subjectsTo: (email) => sentTo(email).map((message) => message.subject),
    async signIn(customer, context = rc()) {
      const result = await c.customers.auth.login(context, { email: customer.email, password: customer.password });
      if (result.next !== "session") throw new Error("expected a verified customer");
      return result.sessionToken;
    },
    async auditActions() {
      const rows = await db.select({ action: auditLog.action }).from(auditLog).orderBy(asc(auditLog.occurredAt));
      return rows.map((row) => row.action);
    },
    async outboxMessages() {
      return db.select({ type: outbox.type, payload: outbox.payload }).from(outbox).orderBy(asc(outbox.createdAt));
    },
    async row(customer) {
      const [found] = await db.select().from(customers).where(eq(customers.id, customer.id));
      if (!found) throw new Error("customer row missing");
      return found;
    },
    async verifiedAt(id) {
      const [row] = await db.select({ at: customers.emailVerifiedAt }).from(customers).where(eq(customers.id, id));
      return row?.at ?? null;
    },
  };
}
