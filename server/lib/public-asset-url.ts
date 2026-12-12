import "server-only";
import { InternalError } from "@/server/lib/errors";

/** Public URL of a catalogue image (product or category art in the public bucket). */
export interface PublicAssetUrls {
  url(key: string): string;
}

/** Placeholder art shipped in `public/` (the dev seed's images). */
const BUNDLED_PREFIX = "placeholders/";
const SAFE_KEY = /^[A-Za-z0-9][A-Za-z0-9._\-/]*$/;

/**
 * Builds image URLs from storage keys: bundled placeholders stay relative (`/placeholders/x.svg`);
 * everything else is served from the public bucket's base URL (PUBLIC_ASSETS_URL).
 */
export class StaticPublicAssetUrls implements PublicAssetUrls {
  constructor(private readonly baseUrl: string | undefined) {}

  url(key: string): string {
    if (!SAFE_KEY.test(key) || key.includes("..")) throw new InternalError("Unsafe asset key");
    if (key.startsWith(BUNDLED_PREFIX)) return `/${key}`;
    if (!this.baseUrl) throw new InternalError("PUBLIC_ASSETS_URL is not set");
    return `${this.baseUrl.replace(/\/+$/, "")}/${key}`;
  }
}
