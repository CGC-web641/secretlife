import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { ImageProcessor } from "@/server/adapters/image/types";
import type { Random } from "@/server/adapters/random";
import type { RateLimiter } from "@/server/adapters/rate-limit/types";
import type { StorageAdapter } from "@/server/adapters/storage/types";
import type { Db } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import { extendDeps } from "@/server/lib/lazy-deps";
import type { Logger } from "@/server/lib/logger";
import type { PublicAssetUrls } from "@/server/lib/public-asset-url";
import { DrizzleCatalogImageSource } from "./infra/drizzle-catalog-image.source";
import { DrizzleUploadRepository } from "./infra/drizzle-upload.repository";
import { MediaAccessService } from "./media-access.service";
import { OrderSlipLookup } from "./order-slip-lookup";
import { ProofMediaService } from "./proof-media.service";
import type { OrderAccess, StaffGuard, UploadLimitsSource } from "./ports";
import { UploadCompletionService } from "./upload-completion.service";
import { CartPhotoService } from "./cart-photo.service";
import { UploadLifecycleService } from "./upload-lifecycle.service";
import { UploadOwnership } from "./upload-ownership";
import { UploadRequestService } from "./upload-request.service";
import { ImageFileVerifier, PdfFileVerifier } from "./verifiers";

// Public surface of the uploads module (prompt 06). Other code imports only from here.
export { DEFAULT_UPLOAD_LIMITS, resolveLimits } from "./domain/upload-policy";
export { isLowResolution, MIN_PRINT_DPI } from "./domain/print-quality";
export { NO_CART, type CartSession, type OrderAccess, type UploadLimitsSource } from "./ports";
export { UPLOAD_RATE_LIMITS, UploadRequestService } from "./upload-request.service";
export { UploadCompletionService } from "./upload-completion.service";
export { DOWNLOAD_TTL_SECONDS, MediaAccessService } from "./media-access.service";
export { UploadLifecycleService } from "./upload-lifecycle.service";
export { PROOF_PREVIEW_MAX, ProofMediaService } from "./proof-media.service";

export interface UploadsServices {
  readonly requests: UploadRequestService;
  readonly completion: UploadCompletionService;
  readonly access: MediaAccessService;
  readonly lifecycle: UploadLifecycleService;
  /** Keeps or discards the photos of the visitor's cart. */
  readonly cartPhotos: CartPhotoService;
  /** The catalog module's `CatalogImageSource` port. */
  readonly forCatalog: DrizzleCatalogImageSource;
  /** The payments module's `SlipUploads` port. */
  readonly forPayments: OrderSlipLookup;
  /** Proof previews (proofs module) and signed links to a customer's own order files (portal). */
  readonly proofMedia: ProofMediaService;
}

export interface UploadsModuleDeps {
  readonly db: Db;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly random: Random;
  readonly log: Logger;
  readonly storage: StorageAdapter;
  readonly image: ImageProcessor;
  readonly rateLimiter: RateLimiter;
  readonly audit: AuditLog;
  readonly assets: PublicAssetUrls;
  readonly storagePrefix: string;
  readonly guard: StaffGuard;
  /** From the orders module. */
  readonly orders: OrderAccess;
  /** From the settings module. */
  readonly limits: UploadLimitsSource;
}

/** Wiring for the composition root. Builds no connection until a service is used. */
export function createUploadsModule(deps: UploadsModuleDeps): UploadsServices {
  const uploads = new DrizzleUploadRepository();
  const ownership = new UploadOwnership(deps);
  const base = extendDeps(deps, { uploads, ownership });
  return {
    requests: new UploadRequestService(extendDeps(base, { get keyPrefix() { return deps.storagePrefix; } })),
    completion: new UploadCompletionService(extendDeps(base, { get verifiers() { return [new ImageFileVerifier(deps.image), new PdfFileVerifier()]; } })),
    access: new MediaAccessService(base),
    lifecycle: new UploadLifecycleService(base),
    cartPhotos: new CartPhotoService(base),
    forCatalog: new DrizzleCatalogImageSource(),
    forPayments: new OrderSlipLookup(uploads),
    proofMedia: new ProofMediaService(base),
  };
}
