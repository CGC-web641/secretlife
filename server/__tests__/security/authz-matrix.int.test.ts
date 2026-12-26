import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { NO_CART } from "@/server/domain/cart-session";
import type { RequestContext } from "@/server/domain/request-context";
import { ForbiddenError, UnauthorizedError } from "@/server/lib/errors";
import { createOrdersHarness, type OrdersHarness } from "@/server/modules/orders/__tests__/orders-harness";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";

// Prompt 15: the single access-control regression test, data-driven from the security guide §5.1
// (amended for customer accounts, prompt 03B: creating an order needs a verified customer, and the
// customer column means "own session", not a token). Each capability calls the real service with
// a valid input, so only the actor decides whether the call gets past authorization.
//
// "allow" means the call does not fail with UnauthorizedError/ForbiddenError (it may still fail
// later for a business reason, e.g. a stage conflict). "deny" means it fails with one of those.
// Per-module suites cover the remaining methods (orders/authz, catalog.authz, admin-customers …).

type Role = "anonymous" | "customer" | "designer" | "owner";
type Rule = "allow" | "deny";
type Fixture = { readonly orderId: string; readonly orderNumber: string };
type Call = (rc: RequestContext, fx: Fixture) => Promise<unknown>;

interface Capability {
  readonly call: Call;
  readonly rules: Readonly<Record<Role, Rule>>;
}

const PUBLIC: Capability["rules"] = { anonymous: "allow", customer: "allow", designer: "allow", owner: "allow" };
const CUSTOMER_ONLY: Capability["rules"] = { anonymous: "deny", customer: "allow", designer: "deny", owner: "deny" };
const STAFF: Capability["rules"] = { anonymous: "deny", customer: "deny", designer: "allow", owner: "allow" };
const OWNER_ONLY: Capability["rules"] = { anonymous: "deny", customer: "deny", designer: "deny", owner: "allow" };

let testDb: TestDb;
let h: OrdersHarness;

/** An id nothing has: an allowed call reaches NotFound, a denied one never gets that far. */
const NO_PRODUCT = "00000000-0000-4000-8000-000000000000";

const CAPABILITIES: Record<string, Capability> = {
  // View catalogue
  "catalogue: list categories": { call: () => h.c.catalog.public.listCategories(), rules: PUBLIC },
  "catalogue: list products": { call: () => h.c.catalog.public.listProducts(), rules: PUBLIC },

  // Create order (customer accounts amendment: a verified customer, never staff or anonymous)
  "checkout: create order": { call: (rc) => h.c.checkout.orders.createOrder(rc, {}, NO_CART), rules: CUSTOMER_ONLY },

  // View own orders / proofs, manage own account
  "account: view profile": { call: (rc) => h.c.customers.account.getProfile(rc), rules: CUSTOMER_ONLY },
  "account: list addresses": { call: (rc) => h.c.customers.addresses.listAddresses(rc), rules: CUSTOMER_ONLY },
  "account: export own data": { call: (rc) => h.c.customers.privacy.exportData(rc), rules: CUSTOMER_ONLY },
  "account: view own proof": { call: (rc, fx) => h.c.proofs.decisions.currentForOrder(rc, fx.orderNumber), rules: CUSTOMER_ONLY },

  // Approve proof / request changes
  "proof: approve": { call: (rc, fx) => h.c.proofs.decisions.decideForOrder(rc, { number: fx.orderNumber, decision: "approved" }), rules: CUSTOMER_ONLY },

  // View order details, customer photos, shipping address
  "orders: view details": { call: (rc, fx) => h.c.orders.query.get(rc, { orderId: fx.orderId }), rules: STAFF },
  "orders: list": { call: (rc) => h.c.orders.query.list(rc, { stage: "new" }), rules: STAFF },
  "dashboard: overview": { call: (rc) => h.c.dashboard.overview.overview(rc, {}), rules: STAFF },

  // Download customer photos (audit-logged)
  "orders: download photos": { call: (rc, fx) => h.c.orders.export.photoZip(rc, { orderId: fx.orderId }), rules: STAFF },

  // Move stage: start design, send proof, production, ship
  "orders: start design": { call: (rc, fx) => h.c.orders.workflow.startDesign(rc, { orderId: fx.orderId }), rules: STAFF },
  "orders: ship": {
    call: (rc, fx) => h.c.orders.shipping.ship(rc, { orderId: fx.orderId, courier: "Domex", tracking: "DX123456", notifyCustomer: false }),
    rules: STAFF,
  },

  // Mark paid (COD / bank), refund, cancel paid order
  "payments: verify bank transfer": { call: (rc, fx) => h.c.payments.offline.verifyBankPayment(rc, { orderId: fx.orderId }), rules: OWNER_ONLY },
  "payments: refund": { call: (rc, fx) => h.c.payments.refunds.refund(rc, { orderId: fx.orderId, amountCents: 100, reason: "Damaged frame" }), rules: OWNER_ONLY },
  "orders: cancel": { call: (rc, fx) => h.c.orders.workflow.cancel(rc, { orderId: fx.orderId, reason: "Customer asked" }), rules: OWNER_ONLY },

  // Products, occasions, sizes, frames, prices: managing them is owner-only. Designers may read
  // the admin lists (prompt 04, read-only screens), which catalog.authz.int.test.ts covers.
  // (Catalogue writes parse before the role check, with no database work in between, so the input is valid.)
  "catalog admin: create category": {
    call: (rc) => h.c.catalog.categories.create(rc, { name: "Wedding", slug: "wedding", type: "occasion", description: "Frames for weddings." }),
    rules: OWNER_ONLY,
  },
  "catalog admin: read products": { call: (rc) => h.c.catalog.products.list(rc), rules: STAFF },

  // Staff accounts, settings, exports
  "staff: list users": { call: (rc) => h.c.auth.directory.listUsers(rc), rules: OWNER_ONLY },
  "settings: edit view": { call: (rc) => h.c.settings.store.editView(rc), rules: OWNER_ONLY },
  "exports: orders CSV": { call: (rc) => h.c.orders.export.exportCsv(rc, { from: "2026-12-01", to: "2026-12-31" }), rules: OWNER_ONLY },
  "exports: audit CSV": { call: (rc) => h.c.audit.viewer.exportCsv(rc, {}), rules: OWNER_ONLY },
  "marketing: overview": { call: (rc) => h.c.marketing.campaigns.overview(rc), rules: OWNER_ONLY },
  "marketing: send test": { call: (rc) => h.c.marketing.campaigns.sendTest(rc, {}), rules: OWNER_ONLY },
  "marketing: send campaign": { call: (rc) => h.c.marketing.campaigns.send(rc, {}), rules: OWNER_ONLY },
  "marketing: stop campaign": { call: (rc) => h.c.marketing.campaigns.stop(rc, {}), rules: OWNER_ONLY },
  "customers admin: search": { call: (rc) => h.c.customers.admin.search(rc, {}), rules: OWNER_ONLY },
  "reviews: read a product's": { call: () => h.c.reviews.product.forProduct({ productId: NO_PRODUCT }), rules: PUBLIC },
  "reviews: own review for the form": { call: (rc) => h.c.reviews.product.mine(rc, { productId: NO_PRODUCT }), rules: PUBLIC },
  "reviews: write one": { call: (rc) => h.c.reviews.product.save(rc, { productId: NO_PRODUCT, rating: 5 }), rules: CUSTOMER_ONLY },
  "reviews admin: search": { call: (rc) => h.c.reviews.admin.search(rc, {}), rules: OWNER_ONLY },
  "reviews admin: hide": { call: (rc) => h.c.reviews.admin.setHidden(rc, { reviewId: NO_PRODUCT, hidden: true }), rules: OWNER_ONLY },
};

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  h = await createOrdersHarness(testDb.db);
});

/** An order of the harness customer with a proof waiting for an answer, so customer calls are "own". */
async function fixture(): Promise<Fixture> {
  const order = await h.order({ stage: "proof_sent" });
  await h.f.makeProof({ order });
  return { orderId: order.id, orderNumber: order.number };
}

const rcFor = (role: Role): RequestContext => h[role];

const isAuthzError = (error: unknown): boolean => error instanceof UnauthorizedError || error instanceof ForbiddenError;

async function outcome(call: Call, role: Role): Promise<Rule> {
  const fx = await fixture();
  try {
    await call(rcFor(role), fx);
    return "allow";
  } catch (error) {
    return isAuthzError(error) ? "deny" : "allow";
  }
}

const ROLES: readonly Role[] = ["anonymous", "customer", "designer", "owner"];

describe.each(Object.entries(CAPABILITIES))("%s", (_name, capability) => {
  it.each(ROLES)("%s", async (role) => {
    expect(await outcome(capability.call, role)).toBe(capability.rules[role]);
  });
});

describe("customer and staff identities never mix", () => {
  it("a customer session is denied every staff and owner capability", async () => {
    const staffOnly = Object.entries(CAPABILITIES).filter(([, c]) => c.rules.customer === "deny");
    expect(staffOnly.length).toBeGreaterThan(10);
    for (const [, capability] of staffOnly) expect(await outcome(capability.call, "customer")).toBe("deny");
  });

  it("an owner session is denied the customer's own-account capabilities", async () => {
    const customerOnly = Object.entries(CAPABILITIES).filter(([, c]) => c.rules.owner === "deny");
    expect(customerOnly.length).toBeGreaterThan(4);
    for (const [, capability] of customerOnly) expect(await outcome(capability.call, "owner")).toBe("deny");
  });
});
