import "server-only";
import type { AdminRole, RequestContext } from "@/server/domain/request-context";
import type { CustomerId } from "@/server/domain/ids";
import { NotFoundError } from "@/server/lib/errors";
import { decodeCursor, encodeCursor } from "@/server/lib/pagination";
import { parseInput } from "@/server/lib/validation";
import {
  AdminCustomerIdInput, AdminCustomerSearchInput, AdminDeleteCustomerInput, SetCustomerDisabledInput,
  type AdminCustomerDetailDto, type AdminCustomerPageDto, type AdminCustomerRowDto,
} from "@/shared/schemas/admin-customers";
import { eraseCustomer, exportCustomerData, type CustomerDataDeps } from "./customer-data";
import type { CustomerDirectory, CustomerRecord } from "./ports";

/** Staff role check (the auth module's guard). Customers and staff never share a guard. */
export interface StaffRoleGuard {
  requireRole(rc: RequestContext, ...roles: readonly AdminRole[]): Promise<unknown>;
}

export interface AdminCustomerDeps extends CustomerDataDeps {
  readonly staff: StaffRoleGuard;
  readonly directory: CustomerDirectory;
}

const ORDERS_SHOWN = 50;

const toRow = (c: CustomerRecord): AdminCustomerRowDto => ({
  id: c.id, fullName: c.fullName, email: c.email, status: c.status, banReason: c.banReason, verified: c.emailVerifiedAt !== null,
  createdAt: c.createdAt.toISOString(), lastLoginAt: c.lastLoginAt?.toISOString() ?? null,
});

/**
 * Admin → Customers (prompt 13): the owner searches and views accounts, disables or enables
 * them, and runs a PDPA export or erasure on the customer's verified request. Owner only (designers
 * see names on orders, never the list); every change and export is audited.
 */
export class AdminCustomerService {
  constructor(private readonly d: AdminCustomerDeps) {}

  /** Newest accounts first, by name or email. @throws UnauthorizedError, ForbiddenError, ValidationError. */
  async search(rc: RequestContext, raw: unknown): Promise<AdminCustomerPageDto> {
    await this.d.staff.requireRole(rc, "owner");
    const input = parseInput(AdminCustomerSearchInput, raw ?? {});
    const rows = await this.d.directory.search(this.d.db, {
      q: input.q ?? null, status: input.status ?? null, cursor: input.cursor ? decodeCursor(input.cursor) : null, limit: input.limit + 1,
    });
    const page = rows.slice(0, input.limit);
    const last = page.at(-1);
    return { items: page.map(toRow), nextCursor: rows.length > input.limit && last ? encodeCursor({ createdAt: last.createdAt, id: last.id }) : null };
  }

  /** One account with its addresses (no street lines), consents and newest orders. @throws …, NotFoundError. */
  async get(rc: RequestContext, raw: unknown): Promise<AdminCustomerDetailDto> {
    await this.d.staff.requireRole(rc, "owner");
    const customer = await this.load(parseInput(AdminCustomerIdInput, raw).customerId);
    const [addresses, consents, orders] = await Promise.all([
      this.d.addresses.listForCustomer(this.d.db, customer.id),
      this.d.consents.listForCustomer(this.d.db, customer.id),
      this.d.orders.summariesForCustomer(this.d.db, customer.id, ORDERS_SHOWN),
    ]);
    return {
      ...toRow(customer),
      termsVersion: customer.termsVersion, termsAcceptedAt: customer.termsAcceptedAt.toISOString(), privacyVersion: customer.privacyVersion,
      marketingConsent: customer.marketingConsentAt !== null,
      addresses: addresses.map((a) => ({ label: a.label, city: a.city, district: a.district, isDefault: a.isDefault })),
      consents: consents.map((c) => ({ purpose: c.purpose, version: c.version, grantedAt: c.grantedAt.toISOString(), withdrawnAt: c.withdrawnAt?.toISOString() ?? null })),
      orders: orders.map((o) => ({ ...o, placedAt: o.placedAt.toISOString() })),
    };
  }

  /**
   * Bans an account with the owner's reason (disabled: signed out everywhere, can't sign in, order
   * or review, and their reviews are hidden), or lifts the ban. A deleted account can't be changed.
   * @throws UnauthorizedError, ForbiddenError, ValidationError, NotFoundError.
   */
  async setDisabled(rc: RequestContext, raw: unknown): Promise<AdminCustomerRowDto> {
    await this.d.staff.requireRole(rc, "owner");
    const input = parseInput(SetCustomerDisabledInput, raw);
    const id = input.customerId as CustomerId;
    await this.d.tx.run(async (tx) => {
      const change = { status: input.disabled ? "disabled" : "active", banReason: input.reason ?? null } as const;
      const changed = await this.d.directory.setStatus(tx, id, change, this.d.clock.now());
      if (!changed) throw new NotFoundError("That customer account doesn't exist or was deleted.");
      if (input.disabled) await this.d.sessions.revokeAll(tx, id);
      await this.d.reviews.setAuthorBanned(tx, id, input.disabled);
      await this.d.audit.record(tx, rc, { action: input.disabled ? "customer.disabled" : "customer.enabled", entityType: "customer", entityId: id });
    });
    return toRow(await this.load(id));
  }

  /** The same JSON the customer can download, for a verified request; audited. @throws …, NotFoundError. */
  async exportData(rc: RequestContext, raw: unknown): Promise<Record<string, unknown>> {
    await this.d.staff.requireRole(rc, "owner");
    const customer = await this.load(parseInput(AdminCustomerIdInput, raw).customerId);
    const data = await exportCustomerData(this.d, customer);
    await this.d.tx.run((tx) => this.d.audit.record(tx, rc, { action: "customer.data_exported_by_staff", entityType: "customer", entityId: customer.id }));
    return data;
  }

  /**
   * Erases an account on the customer's verified request (typed DELETE confirmation), exactly as
   * self-service deletion does. @throws …, NotFoundError, ConflictError (an unfinished order).
   */
  async deleteAccount(rc: RequestContext, raw: unknown): Promise<void> {
    await this.d.staff.requireRole(rc, "owner");
    const customer = await this.load(parseInput(AdminDeleteCustomerInput, raw).customerId);
    if (customer.status === "deleted") throw new NotFoundError("That account was already deleted.");
    await eraseCustomer(this.d, rc, customer, "customer.deleted_by_staff");
  }

  private async load(id: string): Promise<CustomerRecord> {
    const customer = await this.d.customers.findById(this.d.db, id as CustomerId);
    if (!customer) throw new NotFoundError("That customer account doesn't exist.");
    return customer;
  }
}
