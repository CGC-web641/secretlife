import "server-only";
import type { CacheInvalidator } from "@/server/adapters/cache/types";
import type { Clock } from "@/server/adapters/clock";
import type { DbOrTx, Tx } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { AdminRole, RequestContext } from "@/server/domain/request-context";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import { ValidationError } from "@/server/lib/errors";
import { parseInput } from "@/server/lib/validation";
import { PRODUCTION_STEPS } from "@/shared/schemas/orders";
import {
  SECTION_KEYS, HeroBanners, PromoPopup, SETTING_SCHEMAS, SpecialOffer, UpdateSettingInput, UpdateSettingsSectionInput,
  type SettingKey, type SettingsSaveResultDto, type SettingsSection, type SettingsViewDto,
} from "@/shared/schemas/settings";
import type { CatalogImageUrls, StoreSettingsRepository } from "./ports";
import { isSettingKey, SettingsRegistry, toStored } from "./setting-registry";
import { OPTIONS_CHANGED } from "./store-options.service";

/** Staff role check that reports the role (the auth module's guard). */
export interface RoleGuard {
  requireRole(rc: RequestContext, ...roles: readonly AdminRole[]): Promise<{ readonly role: AdminRole }>;
}

export interface StoreSettingsDeps {
  readonly db: DbOrTx;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly audit: AuditLog;
  readonly cache: CacheInvalidator;
  readonly guard: RoleGuard;
  readonly settings: StoreSettingsRepository;
  readonly images: CatalogImageUrls;
  /** Whether ADMIN_ALERT_EMAIL is set (owner alerts are configured in the environment). */
  readonly alertEmail: string | null;
}

/** What designers may read: the studio rules they work by. */
const DESIGNER_SECTIONS: readonly SettingsSection[] = ["studio"];
const OWNER_SECTIONS: readonly SettingsSection[] = ["store", "home", "checkout", "studio", "notifications", "security"];

/** "•••• 6789": the last four digits only. */
export function maskAccountNumber(value: string): string {
  const digits = value.replace(/\D/g, "");
  return digits.length <= 4 ? "••••" : `•••• ${digits.slice(-4)}`;
}

/** A value safe to show or audit: the bank account number masked. */
function masked<T>(key: SettingKey, value: T): T {
  if (key !== "bank_transfer_details" || typeof value !== "object" || value === null || !("accountNumber" in value)) return value;
  const { accountNumber } = value;
  return { ...value, accountNumber: typeof accountNumber === "string" ? maskAccountNumber(accountNumber) : accountNumber };
}

/**
 * What the append-only audit log keeps of a value: bank account masked, and only the number of
 * customer comments, because the names in them could never be erased from the log.
 */
function auditable(key: SettingKey, value: unknown): unknown {
  return key === "customer_reviews" && Array.isArray(value) ? { comments: value.length } : masked(key, value);
}

/** The catalogue images a setting points to. */
function imageIds(key: SettingKey, value: unknown): readonly string[] {
  const present = (ids: readonly (string | null)[]): string[] => ids.filter((id) => id !== null);
  if (key === "special_offer") return present([SpecialOffer.parse(value).imageUploadId]);
  if (key === "promo_popup") return present([PromoPopup.parse(value).imageUploadId]);
  if (key === "hero_banners") return present(HeroBanners.parse(value).flatMap((b) => [b.imageUploadId, b.phoneImageUploadId]));
  return [];
}

/**
 * The owner's Settings area (prompt 13): every key validated by its own schema, each change
 * audited with before and after (bank account masked), public caches purged.
 */
export class StoreSettingsService {
  private readonly registry: SettingsRegistry;

  constructor(private readonly d: StoreSettingsDeps) {
    this.registry = new SettingsRegistry(d.settings);
  }

  /**
   * Owner: every section; designer: the studio section, read-only. The bank account number is
   * masked. @throws UnauthorizedError, ForbiddenError.
   */
  async view(rc: RequestContext): Promise<SettingsViewDto> {
    const { role } = await this.d.guard.requireRole(rc, "owner", "designer");
    return this.build(role === "owner" ? OWNER_SECTIONS : DESIGNER_SECTIONS, false);
  }

  /** Owner only: the values for the edit forms, bank account number in full. @throws UnauthorizedError, ForbiddenError. */
  async editView(rc: RequestContext): Promise<SettingsViewDto> {
    await this.d.guard.requireRole(rc, "owner");
    return this.build(OWNER_SECTIONS, true);
  }

  /** Owner only: sets one key. @throws UnauthorizedError, ForbiddenError, ValidationError. */
  async update(rc: RequestContext, raw: unknown): Promise<SettingsSaveResultDto> {
    await this.d.guard.requireRole(rc, "owner");
    const { key, value } = parseInput(UpdateSettingInput, raw);
    return this.save(rc, [[key, value]]);
  }

  /**
   * Owner only: saves some or all keys of one section in one transaction; a key from another
   * section is refused. @throws UnauthorizedError, ForbiddenError, ValidationError.
   */
  async updateSection(rc: RequestContext, raw: unknown): Promise<SettingsSaveResultDto> {
    await this.d.guard.requireRole(rc, "owner");
    const { section, values } = parseInput(UpdateSettingsSectionInput, raw);
    const allowed = SECTION_KEYS[section];
    const entries = Object.entries(values);
    const stray = entries.find(([key]) => !isSettingKey(key) || !allowed.includes(key));
    if (stray || entries.length === 0) throw new ValidationError("Some settings don't belong to this section.");
    return this.save(rc, entries as [SettingKey, unknown][]);
  }

  private async build(sections: readonly SettingsSection[], unmasked: boolean): Promise<SettingsViewDto> {
    const keys = sections.flatMap((section) => SECTION_KEYS[section]);
    const values = await this.registry.getMany(this.d.db, keys);
    const bank = values.bank_transfer_details;
    const shown = unmasked || !bank ? values : { ...values, bank_transfer_details: masked("bank_transfer_details", bank) };
    return {
      sections, values: shown, unmasked,
      info: { alertEmailConfigured: this.d.alertEmail !== null, productionChecklist: [...PRODUCTION_STEPS] },
    };
  }

  private async save(rc: RequestContext, entries: readonly (readonly [SettingKey, unknown])[]): Promise<SettingsSaveResultDto> {
    const parsed = entries.map(([key, value]) => [key, this.validate(key, value)] as const);
    await this.requireLibraryImages(parsed);
    const now = this.d.clock.now();
    const by = rc.actor.type === "admin" ? rc.actor.id : null;
    const changed = await this.d.tx.run(async (tx) => {
      const done: SettingKey[] = [];
      for (const [key, value] of parsed) {
        if (await this.saveOne(tx, rc, { key, value, now, by })) done.push(key);
      }
      return done;
    });
    if (changed.length > 0) this.d.cache.invalidate({ tags: [...OPTIONS_CHANGED.tags, "settings"], paths: OPTIONS_CHANGED.paths });
    return { changed };
  }

  private validate(key: SettingKey, value: unknown): unknown {
    const result = SETTING_SCHEMAS[key].safeParse(value);
    if (result.success) return result.data;
    throw new ValidationError(undefined, { [key]: result.error.issues.map((issue) => issue.message) });
  }

  /** The home page's pictures must be verified images from the catalogue library. */
  private async requireLibraryImages(entries: readonly (readonly [SettingKey, unknown])[]): Promise<void> {
    for (const [key, value] of entries) {
      const urls = await Promise.all(imageIds(key, value).map((id) => this.d.images.catalogImageUrl(id)));
      if (urls.includes(null)) throw new ValidationError(undefined, { [key]: ["Choose an image from the library."] });
    }
  }

  private async saveOne(tx: Tx, rc: RequestContext, change: { readonly key: SettingKey; readonly value: unknown; readonly now: Date; readonly by: string | null }): Promise<boolean> {
    const { key, value } = change;
    const before = await this.registry.get(tx, key);
    if (JSON.stringify(before) === JSON.stringify(value)) return false;
    await this.d.settings.setJson(tx, key, toStored(value), { now: change.now, by: change.by });
    await this.d.audit.record(tx, rc, {
      action: "settings.updated", entityType: "settings", entityId: key,
      details: { before: auditable(key, before), after: auditable(key, value) },
    });
    return true;
  }
}
