import "server-only";
import type { DbOrTx } from "@/server/db/client";
import type { HomeContentDto, PromoPopupDto } from "@/shared/schemas/settings";
import type { CatalogImageUrls, StoreSettingsRepository } from "./ports";
import { SettingsRegistry } from "./setting-registry";

export interface HomeContentDeps {
  readonly db: DbOrTx;
  readonly settings: StoreSettingsRepository;
  readonly images: CatalogImageUrls;
}

/** The home page content the owner edits in Settings. Public: anyone may read it. */
export class HomeContentService {
  private readonly registry: SettingsRegistry;

  constructor(private readonly d: HomeContentDeps) {
    this.registry = new SettingsRegistry(d.settings);
  }

  /** The top banners, the pop-up, the offers panel and the customers' comments. A banner whose image is gone is left out. */
  async content(): Promise<HomeContentDto> {
    const [slides, offer, reviews] = await Promise.all([this.registry.get(this.d.db, "hero_banners"), this.registry.get(this.d.db, "special_offer"), this.registry.get(this.d.db, "customer_reviews")]);
    const { imageUploadId, ...text } = offer;
    const banners = await Promise.all(slides.map(async ({ imageUploadId: wide, phoneImageUploadId: phone, alt }) => {
      const [url, phoneUrl] = await Promise.all([this.d.images.catalogImageUrl(wide), phone ? this.d.images.catalogImageUrl(phone) : null]);
      return url ? [{ url, phoneUrl, alt }] : [];
    }));
    return { banners: banners.flat(), popup: await this.popup(), offer: { ...text, imageUrl: imageUploadId ? await this.d.images.catalogImageUrl(imageUploadId) : null }, reviews };
  }

  private async popup(): Promise<PromoPopupDto | null> {
    const { enabled, imageUploadId, kind, alt, buttonLabel, note } = await this.registry.get(this.d.db, "promo_popup");
    if (!enabled) return null;
    const url = imageUploadId ? await this.d.images.catalogImageUrl(imageUploadId) : null;
    return { kind, buttonLabel, note, picture: imageUploadId && url ? { id: imageUploadId, url, alt } : null };
  }
}
