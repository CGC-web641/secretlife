import "server-only";
import type { CacheInvalidation, CacheInvalidator } from "@/server/adapters/cache/types";
import type { Clock } from "@/server/adapters/clock";
import type { Random } from "@/server/adapters/random";
import type { DbOrTx, Tx } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { AdminRole, RequestContext } from "@/server/domain/request-context";
import { assertNever } from "@/server/lib/assert-never";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import { ConflictError, NotFoundError, ValidationError } from "@/server/lib/errors";
import { parseInput } from "@/server/lib/validation";
import { DeleteOptionInput, SaveAddOnInput, SaveFrameColourInput, SaveFrameSizeInput, SaveFrameTypeInput } from "@/shared/schemas/catalog";
import type { AddOnRecord, FrameColourRecord, FrameSizeRecord, FrameTypeRecord, OptionRecord, OptionStore, OptionUsage, StoreSettingsRepository } from "./ports";
import type { AdminOptionsDto, AffectedProductDto, DeliverySettingsDto, OptionKind, OptionSaveResultDto, StoreOptionsDto } from "./types";

/** Staff authorization (the auth module's AdminGuard satisfies it). */
export interface StaffGuard {
  requireRole(rc: RequestContext, ...roles: readonly AdminRole[]): Promise<unknown>;
}

export interface StoreOptionsDeps {
  readonly db: DbOrTx;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly random: Random;
  readonly audit: AuditLog;
  readonly guard: StaffGuard;
  readonly cache: CacheInvalidator;
  readonly sizes: OptionStore<FrameSizeRecord>;
  readonly colours: OptionStore<FrameColourRecord>;
  readonly frameTypes: OptionStore<FrameTypeRecord>;
  readonly addOns: OptionStore<AddOnRecord>;
  readonly settings: StoreSettingsRepository;
  readonly usage: OptionUsage;
}

/** Defaults match the seed; the owner changes them in the settings table. */
export const DELIVERY_DEFAULTS: DeliverySettingsDto = { feeCents: 40_000, freeThresholdCents: 1_200_000 };
const DELIVERY_KEYS = { feeCents: "delivery_fee_cents", freeThresholdCents: "free_delivery_threshold_cents" } as const;

/** Options feed every product page, the configurator and checkout. */
export const OPTIONS_CHANGED: CacheInvalidation = { tags: ["catalog", "store-options"], paths: ["/", "/sitemap.xml"] };

const UNIQUE_FIELD: Record<OptionKind, string> = { size: "label", colour: "name", frame_type: "name", add_on: "code" };
const ALREADY_USED: Record<OptionKind, string> = {
  size: "Another size already has this name.",
  colour: "Another colour already has this name.",
  frame_type: "Another frame type already has this name.",
  add_on: "Another extra already uses this code.",
};

/**
 * Store options (prompt 04, `settings` module): frame sizes, colours and types, checkout add-ons and
 * delivery settings. Reads are public or staff; every write is owner only, audited and purges the
 * public pages that show options.
 */
export class StoreOptionsService {
  constructor(private readonly d: StoreOptionsDeps) {}

  /** Active options plus delivery settings, for the configurator and checkout. Public. */
  async getStoreOptions(): Promise<StoreOptionsDto> {
    const [sizes, colours, frameTypes, addOns, delivery] = await Promise.all([
      this.d.sizes.list(this.d.db, { activeOnly: true }),
      this.d.colours.list(this.d.db, { activeOnly: true }),
      this.d.frameTypes.list(this.d.db, { activeOnly: true }),
      this.d.addOns.list(this.d.db, { activeOnly: true }),
      this.delivery(this.d.db),
    ]);
    return {
      sizes: sizes.map(({ active: _a, sort: _s, ...size }) => size),
      colours: colours.map(({ active: _a, sort: _s, ...colour }) => colour),
      frameTypes: frameTypes.map(({ active: _a, sort: _s, ...type }) => type),
      addOns: addOns.map(({ active: _a, sort: _s, ...addOn }) => addOn),
      delivery,
    };
  }

  /** Every option, active or not. Owner and designer (read-only for designers). @throws 401, 403. */
  async listForAdmin(rc: RequestContext): Promise<AdminOptionsDto> {
    await this.d.guard.requireRole(rc, "owner", "designer");
    const [sizes, colours, frameTypes, addOns, delivery] = await Promise.all([
      this.d.sizes.list(this.d.db, { activeOnly: false }),
      this.d.colours.list(this.d.db, { activeOnly: false }),
      this.d.frameTypes.list(this.d.db, { activeOnly: false }),
      this.d.addOns.list(this.d.db, { activeOnly: false }),
      this.delivery(this.d.db),
    ]);
    const strip = <R extends OptionRecord>({ sort: _s, ...rest }: R): Omit<R, "sort"> => rest;
    return { sizes: sizes.map(strip), colours: colours.map(strip), frameTypes: frameTypes.map(strip), addOns: addOns.map(strip), delivery };
  }

  /**
   * Creates (`id: null`) or updates a frame size. Deactivating a size that active products use is
   * allowed and returns them as a warning. Owner only. @throws 401, 403, 404, ValidationError.
   */
  async saveSize(rc: RequestContext, raw: unknown): Promise<OptionSaveResultDto> {
    const input = parseInput(SaveFrameSizeInput, raw);
    const { id, ...fields } = input;
    return this.save(rc, this.d.sizes, id, (base) => ({ ...base, ...fields }));
  }

  /** Creates or updates a frame colour; same rules as `saveSize`. */
  async saveColour(rc: RequestContext, raw: unknown): Promise<OptionSaveResultDto> {
    const input = parseInput(SaveFrameColourInput, raw);
    const { id, ...fields } = input;
    return this.save(rc, this.d.colours, id, (base) => ({ ...base, ...fields, hex: fields.hex.toLowerCase() }));
  }

  /**
   * Creates or updates a frame type with its price at each size (sizes left out don't offer it).
   * Same rules as `saveSize`. @throws ValidationError when a size no longer exists.
   */
  async saveFrameType(rc: RequestContext, raw: unknown): Promise<OptionSaveResultDto> {
    const { id, ...fields } = parseInput(SaveFrameTypeInput, raw);
    const known = new Set((await this.d.sizes.list(this.d.db, { activeOnly: false })).map((s) => s.id));
    const missing = fields.prices.findIndex((p) => !known.has(p.sizeId));
    if (missing >= 0) throw new ValidationError(undefined, { [`prices.${missing}.sizeId`]: ["This size no longer exists. Refresh and try again."] });
    return this.save(rc, this.d.frameTypes, id, (base) => ({ ...base, ...fields }));
  }

  /** Creates or updates a checkout add-on. Owner only. */
  async saveAddOn(rc: RequestContext, raw: unknown): Promise<OptionSaveResultDto> {
    const input = parseInput(SaveAddOnInput, raw);
    const { id, ...fields } = input;
    return this.save(rc, this.d.addOns, id, (base) => ({ ...base, ...fields }));
  }

  /**
   * Hard-deletes an option nothing references (no product, no order). Owner only.
   * @throws 404, ConflictError (409) when products or orders still use it.
   */
  async deleteOption(rc: RequestContext, raw: unknown): Promise<void> {
    await this.d.guard.requireRole(rc, "owner");
    const { kind, id } = parseInput(DeleteOptionInput, raw);
    const store = this.store(kind);
    await this.d.tx.run(async (tx) => {
      const existing = await store.find(tx, id);
      if (!existing) throw new NotFoundError();
      if (kind !== "add_on") {
        const users = await this.d.usage.productsUsingOption(tx, kind, id, { activeOnly: false });
        if (users.length > 0) throw new ConflictError(`${users.length} product${users.length === 1 ? " uses" : "s use"} this option. Deactivate it instead.`);
      }
      if (!(await store.delete(tx, id))) throw new ConflictError("Past orders refer to this option. Deactivate it instead.");
      await this.d.audit.record(tx, rc, { action: "catalog.option.deleted", entityType: store.entityType, entityId: id, details: { before: existing } });
    });
    this.d.cache.invalidate(OPTIONS_CHANGED);
  }

  private async save<R extends OptionRecord>(
    rc: RequestContext,
    store: OptionStore<R>,
    id: string | null,
    build: (base: { readonly id: string; readonly sort: number }) => R,
  ): Promise<OptionSaveResultDto> {
    await this.d.guard.requireRole(rc, "owner");
    const result = await this.d.tx.run(async (tx) => {
      const existing = await this.existing(tx, store, id);
      const record = build({ id: existing?.id ?? this.d.random.uuid(), sort: existing?.sort ?? (await store.nextSort(tx)) });
      if (!(await store.save(tx, record, this.d.clock.now()))) {
        throw new ValidationError(undefined, { [UNIQUE_FIELD[store.kind]]: [ALREADY_USED[store.kind]] });
      }
      const affectedProducts = await this.hiddenFrom(tx, store.kind, existing, record);
      await this.d.audit.record(tx, rc, {
        action: existing ? "catalog.option.updated" : "catalog.option.created",
        entityType: store.entityType,
        entityId: record.id,
        details: { before: existing, after: record, affectedProducts: affectedProducts.length },
      });
      return { id: record.id, affectedProducts };
    });
    this.d.cache.invalidate(OPTIONS_CHANGED);
    return result;
  }

  /** The option being edited (null when creating). @throws NotFoundError for an unknown id. */
  private async existing<R extends OptionRecord>(tx: Tx, store: OptionStore<R>, id: string | null): Promise<R | null> {
    if (id === null) return null;
    const found = await store.find(tx, id);
    if (!found) throw new NotFoundError();
    return found;
  }

  /** Active products that lose this size, colour or frame type because it was just deactivated (a warning for the owner). */
  private async hiddenFrom(tx: Tx, kind: OptionKind, before: OptionRecord | null, after: OptionRecord): Promise<AffectedProductDto[]> {
    if (kind === "add_on" || before?.active !== true || after.active) return [];
    return this.d.usage.productsUsingOption(tx, kind, after.id, { activeOnly: true });
  }

  private store(kind: OptionKind): OptionStore<OptionRecord> {
    switch (kind) {
      case "size":
        return this.d.sizes;
      case "colour":
        return this.d.colours;
      case "frame_type":
        return this.d.frameTypes;
      case "add_on":
        return this.d.addOns;
      default:
        return assertNever(kind);
    }
  }

  /**
   * Active add-ons and delivery settings for the pricing module's quotes (its `CheckoutPricingSource`
   * port). Reads through `db`, so a checkout transaction sees one snapshot. Public data.
   */
  async checkoutPricing(db: DbOrTx): Promise<{ readonly addOns: readonly { readonly id: string; readonly code: string; readonly name: string; readonly priceCents: number }[]; readonly delivery: DeliverySettingsDto }> {
    const [addOns, delivery] = await Promise.all([this.d.addOns.list(db, { activeOnly: true }), this.delivery(db)]);
    return { addOns: addOns.map(({ id, code, name, priceCents }) => ({ id, code, name, priceCents })), delivery };
  }

  private async delivery(db: DbOrTx): Promise<DeliverySettingsDto> {
    const values = await this.d.settings.getIntegers(db, Object.values(DELIVERY_KEYS));
    return {
      feeCents: values.get(DELIVERY_KEYS.feeCents) ?? DELIVERY_DEFAULTS.feeCents,
      freeThresholdCents: values.get(DELIVERY_KEYS.freeThresholdCents) ?? DELIVERY_DEFAULTS.freeThresholdCents,
    };
  }
}
