import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { Random } from "@/server/adapters/random";
import type { DbOrTx, Tx } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { CustomerId } from "@/server/domain/ids";
import type { RequestContext } from "@/server/domain/request-context";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import { NotFoundError, ValidationError } from "@/server/lib/errors";
import type { CustomerGuard } from "./customer-guard";
import type { AddressFields, AddressRecord, AddressRepository } from "./ports";
import type { AddressDto, AddressInput, UpdateAddressInput } from "./schemas";

export const MAX_ADDRESSES = 5;

export interface CustomerAddressDeps {
  readonly db: DbOrTx;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly random: Random;
  readonly audit: AuditLog;
  readonly guard: CustomerGuard;
  readonly addresses: AddressRepository;
}

function fields(input: AddressInput): AddressFields {
  return {
    label: input.label, recipientName: input.recipientName, line1: input.line1, line2: input.line2,
    city: input.city, district: input.district, postalCode: input.postalCode,
  };
}

/** Account → Addresses: up to 5 saved delivery addresses, exactly one of them the default. */
export class CustomerAddressService {
  constructor(private readonly d: CustomerAddressDeps) {}

  /** The customer's addresses, default first. */
  async listAddresses(rc: RequestContext): Promise<AddressDto[]> {
    const actor = this.d.guard.requireCustomer(rc);
    return (await this.d.addresses.listForCustomer(this.d.db, actor.id)).map(toDto);
  }

  /**
   * Saves a new address; the first one (or one marked "make default") becomes the default.
   * @throws ValidationError when 5 addresses are already saved.
   */
  async addAddress(rc: RequestContext, input: AddressInput): Promise<{ readonly id: string }> {
    const actor = this.d.guard.requireCustomer(rc);
    const id = this.d.random.uuid();
    await this.d.tx.run(async (tx) => {
      const existing = await this.d.addresses.listForCustomer(tx, actor.id);
      if (existing.length >= MAX_ADDRESSES) {
        throw new ValidationError(`You can save up to ${MAX_ADDRESSES} addresses. Remove one to add another.`);
      }
      const isDefault = input.makeDefault || existing.length === 0;
      const now = this.d.clock.now();
      if (isDefault) await this.d.addresses.setDefault(tx, actor.id, null, now);
      await this.d.addresses.insert(tx, { ...fields(input), id, customerId: actor.id, isDefault, now });
      await this.record(tx, rc, { customerId: actor.id, action: "customer.address.added", addressId: id });
    });
    return { id };
  }

  /** @throws NotFoundError for an address that isn't the customer's. */
  async updateAddress(rc: RequestContext, input: UpdateAddressInput): Promise<void> {
    const actor = this.d.guard.requireCustomer(rc);
    await this.d.tx.run(async (tx) => {
      const now = this.d.clock.now();
      if (!(await this.d.addresses.update(tx, actor.id, { id: input.addressId, fields: fields(input), now }))) throw new NotFoundError();
      if (input.makeDefault) await this.d.addresses.setDefault(tx, actor.id, input.addressId, now);
      await this.record(tx, rc, { customerId: actor.id, action: "customer.address.updated", addressId: input.addressId });
    });
  }

  /** Removes an address; when it was the default, the oldest remaining one takes over. */
  async removeAddress(rc: RequestContext, addressId: string): Promise<void> {
    const actor = this.d.guard.requireCustomer(rc);
    await this.d.tx.run(async (tx) => {
      const address = await this.d.addresses.findForCustomer(tx, actor.id, addressId);
      if (!address || !(await this.d.addresses.remove(tx, actor.id, addressId))) throw new NotFoundError();
      if (address.isDefault) {
        const [next] = await this.d.addresses.listForCustomer(tx, actor.id);
        if (next) await this.d.addresses.setDefault(tx, actor.id, next.id, this.d.clock.now());
      }
      await this.record(tx, rc, { customerId: actor.id, action: "customer.address.removed", addressId });
    });
  }

  /** @throws NotFoundError for an address that isn't the customer's. */
  async setDefaultAddress(rc: RequestContext, addressId: string): Promise<void> {
    const actor = this.d.guard.requireCustomer(rc);
    await this.d.tx.run(async (tx) => {
      if (!(await this.d.addresses.findForCustomer(tx, actor.id, addressId))) throw new NotFoundError();
      await this.d.addresses.setDefault(tx, actor.id, addressId, this.d.clock.now());
      await this.record(tx, rc, { customerId: actor.id, action: "customer.address.default_set", addressId });
    });
  }

  private record(tx: Tx, rc: RequestContext, e: { readonly customerId: CustomerId; readonly action: string; readonly addressId: string }): Promise<void> {
    return this.d.audit.record(tx, rc, { action: e.action, entityType: "customer", entityId: e.customerId, details: { addressId: e.addressId } });
  }
}

function toDto(row: AddressRecord): AddressDto {
  return {
    id: row.id, label: row.label, recipientName: row.recipientName, line1: row.line1, line2: row.line2,
    city: row.city, district: row.district, postalCode: row.postalCode, isDefault: row.isDefault,
  };
}
