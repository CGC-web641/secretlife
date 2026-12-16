import "server-only";
import type { DbOrTx } from "@/server/db/client";
import type { StoreSettingsRepository } from "./ports";
import { SettingsRegistry } from "./setting-registry";

/** The shop identity the SEO module publishes (Organization JSON-LD, feeds, share images). */
export interface SeoSettingsDto {
  readonly shopName: string;
  readonly supportEmail: string;
  /** E.164, e.g. +94771234567. */
  readonly whatsappNumber: string;
  /** Profile URLs the owner has set (https only, per the setting's schema), for `sameAs`. */
  readonly socialLinks: readonly string[];
}

/** Reads the public shop identity; a missing or malformed value falls back to its default. */
export class SeoSettingsReader {
  private readonly registry: SettingsRegistry;

  constructor(settings: StoreSettingsRepository) {
    this.registry = new SettingsRegistry(settings);
  }

  async forSeo(db: DbOrTx): Promise<SeoSettingsDto> {
    const [shopName, supportEmail, whatsappNumber, social] = await Promise.all([
      this.registry.get(db, "shop_name"),
      this.registry.get(db, "support_email"),
      this.registry.get(db, "whatsapp_number"),
      this.registry.get(db, "social_links"),
    ]);
    const socialLinks = Object.values(social).filter((url): url is string => typeof url === "string" && url.length > 0);
    return { shopName, supportEmail, whatsappNumber, socialLinks };
  }
}
