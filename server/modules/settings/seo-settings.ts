import "server-only";
import type { DbOrTx } from "@/server/db/client";
import type { StoreSettingsRepository } from "./ports";
import type { SocialNetwork, SocialProfile } from "@/shared/schemas/settings";
import { SettingsRegistry } from "./setting-registry";

/** The shop identity the SEO module publishes (Organization JSON-LD, feeds, share images). */
export interface SeoSettingsDto {
  readonly shopName: string;
  readonly supportEmail: string;
  /** E.164, e.g. +94771234567. */
  readonly whatsappNumber: string;
  /** The profiles the owner has set (https only, per the setting's schema): footer links and `sameAs`. */
  readonly socialLinks: readonly SocialProfile[];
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
    const socialLinks = (Object.keys(social) as SocialNetwork[]).flatMap((network) => {
      const url = social[network];
      return url ? [{ network, url }] : [];
    });
    return { shopName, supportEmail, whatsappNumber, socialLinks };
  }
}
