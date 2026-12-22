import "server-only";
import type { UrlSigner } from "@/server/adapters/storage/types";
import type { Clock } from "@/server/adapters/clock";
import type { DbOrTx } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { RequestContext } from "@/server/domain/request-context";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import { ForbiddenError, NotFoundError } from "@/server/lib/errors";
import type { PublicAssetUrls } from "@/server/lib/public-asset-url";
import { parseInput } from "@/server/lib/validation";
import { DownloadUrlInput, type DownloadUrlDto } from "@/shared/schemas/uploads";
import { isCatalogImage } from "./domain/upload-policy";
import type { OrderAccess, StaffGuard, UploadRecord, UploadRepository } from "./ports";

export interface MediaAccessDeps {
  readonly db: DbOrTx;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly audit: AuditLog;
  readonly storage: UrlSigner;
  readonly uploads: UploadRepository;
  readonly orders: OrderAccess;
  readonly guard: StaffGuard;
  readonly assets: PublicAssetUrls;
}

/** Signed download links last 10 minutes. */
export const DOWNLOAD_TTL_SECONDS = 10 * 60;

const EXTENSIONS: Readonly<Record<string, string>> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" };

/** Downloads of stored files: short-lived signed links for staff, public URLs for catalogue images. */
export class MediaAccessService {
  constructor(private readonly d: MediaAccessDeps) {}

  /**
   * A link to a verified file. Customer photos, slips and proofs: designers and owners only, as a
   * 10-minute signed link named like `SL2052_item1_photo1.jpg`, audited (`media.downloaded`).
   * Catalogue images: their public URL (never a signed private one). Customers reach their own
   * proofs through the proof token (prompt 10), not here.
   * @throws UnauthorizedError, ForbiddenError, NotFoundError.
   */
  async getDownloadUrl(rc: RequestContext, raw: unknown): Promise<DownloadUrlDto> {
    const { uploadId, variant } = parseInput(DownloadUrlInput, raw);
    await this.d.guard.requireRole(rc, "owner", "designer");
    const upload = await this.d.uploads.find(this.d.db, uploadId);
    if (upload?.status !== "verified") throw new NotFoundError();
    const key = variant === "thumb" ? upload.thumbKey : upload.key;
    if (!key) throw new NotFoundError();
    if (isCatalogImage(upload.purpose)) return { url: this.d.assets.url(key), expiresAt: null };

    const downloadName = variant === "original" ? await this.fileName(upload) : undefined;
    const url = await this.d.storage.signDownload({ bucket: "private", key }, { expiresInSeconds: DOWNLOAD_TTL_SECONDS, ...(downloadName ? { downloadName } : {}) });
    await this.d.tx.run((tx) => this.d.audit.record(tx, rc, { action: "media.downloaded", entityType: "upload", entityId: upload.id, details: { purpose: upload.purpose, variant } }));
    return { url, expiresAt: new Date(this.d.clock.now().getTime() + DOWNLOAD_TTL_SECONDS * 1000).toISOString() };
  }

  /** The public URL of a verified catalogue image. @throws ForbiddenError for any other file. */
  getPublicUrl(upload: Pick<UploadRecord, "purpose" | "status" | "key">): string {
    if (!isCatalogImage(upload.purpose) || upload.status !== "verified") throw new ForbiddenError();
    return this.d.assets.url(upload.key);
  }

  /** The public URL for an upload id (the settings module's `CatalogImageUrls` port), or null for anything but a verified catalogue image. */
  async catalogImageUrl(uploadId: string): Promise<string | null> {
    const upload = await this.d.uploads.find(this.d.db, uploadId);
    return upload?.status === "verified" && isCatalogImage(upload.purpose) ? this.d.assets.url(upload.key) : null;
  }

  /** `SL2052_item1_photo1.jpg` for order photos, `SL2052_slip.pdf` for other order files. */
  private async fileName(upload: UploadRecord): Promise<string> {
    const ext = EXTENSIONS[upload.mime ?? ""] ?? "bin";
    if (upload.purpose === "photo") {
      const placement = await this.d.orders.photoPlacement(this.d.db, upload.id);
      if (placement) return `${placement.orderNumber}_item${placement.item}_photo${placement.slot}.${ext}`;
    }
    const order = upload.ownerType === "order" ? await this.d.orders.orderOwner(this.d.db, upload.ownerRef) : null;
    return `${order?.number ?? upload.id.slice(0, 8)}_${upload.purpose}.${ext}`;
  }
}
