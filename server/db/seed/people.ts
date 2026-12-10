import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { argon2id } from "hash-wasm";
import { Token } from "@/server/domain/token";
import { adminTokens, adminUsers, customerAddresses, customers } from "@/server/db/schema";
import { CURRENT_PRIVACY_VERSION, CURRENT_TERMS } from "@/shared/legal/terms-versions";
import { orders as mockOrders } from "@/shared/mock-data/orders";
import { required } from "./catalog";
import { asDistrict, type SeedContext, type SeedOptions } from "./types";

const INVITE_HOURS = 48;
const STAFF = [
  { email: "owner@secretlife.test", name: "Shop Owner", role: "owner" },
  { email: "designer@secretlife.test", name: "Shop Designer", role: "designer" },
] as const;

/** Printed to the console for local and staging testing only. Production refuses to seed. */
export const DEMO_PASSWORD = "Demo-Password-2026!";

export interface DemoCustomer {
  readonly id: string;
  readonly fullName: string;
  readonly email: string;
}

/**
 * argon2id with the staff-auth parameters (m = 19 MiB, t = 2, p = 1).
 * TODO(03): use the shared PasswordHasher once prompt 03 / 03B extract it (identity-shared).
 */
async function hashPassword(ctx: SeedContext, password: string): Promise<string> {
  return argon2id({
    password, salt: ctx.random.bytes(16), iterations: 2, parallelism: 1, memorySize: 19_456, hashLength: 32, outputType: "encoded",
  });
}

/** A fresh invite link for a staff member who hasn't accepted yet; older unused invites are removed. */
async function issueInvite(ctx: SeedContext, userId: string, options: SeedOptions): Promise<void> {
  await ctx.tx.delete(adminTokens).where(and(eq(adminTokens.userId, userId), eq(adminTokens.purpose, "invite"), isNull(adminTokens.usedAt)));
  const token = Token.generate(ctx.random);
  const now = ctx.clock.now();
  await ctx.tx.insert(adminTokens).values({
    id: ctx.random.uuid(), userId, purpose: "invite", tokenHash: await token.hash(),
    expiresAt: new Date(now.getTime() + INVITE_HOURS * 3_600_000), createdAt: now,
  });
  // Invite links are secrets: printed in local development only, never logged.
  if (options.appEnv === "development") options.print(`Invite (${INVITE_HOURS} h): ${options.appUrl}/admin/invite/${token.value}`);
}

/** One owner and one designer, both invited. Re-running issues new invite links and keeps the users. */
export async function seedStaff(ctx: SeedContext, options: SeedOptions): Promise<{ ownerId: string }> {
  let ownerId = "";
  for (const staff of STAFF) {
    const now = ctx.clock.now();
    await ctx.tx
      .insert(adminUsers)
      .values({ id: ctx.random.uuid(), ...staff, status: "invited", createdAt: now, updatedAt: now })
      .onConflictDoNothing({ target: adminUsers.email });
    const [user] = await ctx.tx.select().from(adminUsers).where(eq(adminUsers.email, staff.email));
    const row = required(user, `staff ${staff.email}`);
    if (row.status === "invited") await issueInvite(ctx, row.id, options);
    if (row.role === "owner") ownerId = row.id;
  }
  return { ownerId };
}

/** The first two mock order customers become verified demo accounts with a default address. */
function demoSources(): (typeof mockOrders)[number][] {
  return mockOrders.slice(0, 2);
}

async function ensureDefaultAddress(ctx: SeedContext, customer: DemoCustomer, source: (typeof mockOrders)[number]): Promise<void> {
  const existing = await ctx.tx.select({ id: customerAddresses.id }).from(customerAddresses).where(eq(customerAddresses.customerId, customer.id));
  if (existing.length > 0) return;
  const s = source.shipping;
  await ctx.tx.insert(customerAddresses).values({
    id: ctx.random.uuid(), customerId: customer.id, label: "Home", recipientName: customer.fullName,
    line1: s.address, line2: s.apartment ?? null, city: s.city, district: asDistrict(s.district), postalCode: s.postalCode ?? null,
    isDefault: true, createdAt: ctx.clock.now(), updatedAt: ctx.clock.now(),
  });
}

/** Two verified demo customers (local, test and staging only; production never seeds). */
export async function seedDemoCustomers(ctx: SeedContext, options: SeedOptions): Promise<DemoCustomer[]> {
  const demo: DemoCustomer[] = [];
  for (const source of demoSources()) {
    const email = source.customer.email.toLowerCase();
    const now = ctx.clock.now();
    await ctx.tx
      .insert(customers)
      .values({
        id: ctx.random.uuid(), email, emailVerifiedAt: now, fullName: source.customer.name,
        passwordHash: await hashPassword(ctx, DEMO_PASSWORD), termsVersion: CURRENT_TERMS.version, termsAcceptedAt: now,
        privacyVersion: CURRENT_PRIVACY_VERSION, createdAt: now, updatedAt: now,
      })
      .onConflictDoNothing({ target: customers.email });
    const [row] = await ctx.tx.select({ id: customers.id, fullName: customers.fullName, email: customers.email }).from(customers).where(eq(customers.email, email));
    const customer = required(row, `customer ${email}`);
    await ensureDefaultAddress(ctx, customer, source);
    demo.push(customer);
  }
  options.print(`Demo customers: ${demo.map((c) => c.email).join(", ")} / password ${DEMO_PASSWORD}`);
  return demo;
}
