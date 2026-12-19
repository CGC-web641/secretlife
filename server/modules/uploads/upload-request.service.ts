import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { Random } from "@/server/adapters/random";
import { enforceRateLimit, type RateLimiter } from "@/server/adapters/rate-limit/types";
import type { UrlSigner } from "@/server/adapters/storage/types";
import type { DbOrTx } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { RequestContext } from "@/server/domain/request-context";
import { ConflictError, ValidationError } from "@/server/lib/errors";
import type { Logger } from "@/server/lib/logger";
import { parseInput } from "@/server/lib/validation";
import { RequestUploadInput, type SignedUploadDto } from "@/shared/schemas/uploads";
import { objectKey } from "./domain/storage-keys";
import { isCatalogImage, PENDING_TTL_MS, resolveLimits, type UploadLimits } from "./domain/upload-policy";
import type { CartSession, UploadLimitsSource, UploadRepository } from "./ports";
import type { UploadOwnership } from "./upload-ownership";

export const UPLOAD_RATE_LIMITS = {
  perIp: { limit: 60, windowSeconds: 60 * 60 },
  perCart: { limit: 30, windowSeconds: 60 * 60 },
} as const;

export interface UploadRequestDeps {
  readonly db: DbOrTx;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly random: Random;
  readonly log: Logger;
  readonly storage: UrlSigner;
  readonly rateLimiter: RateLimiter;
  readonly uploads: UploadRepository;
  readonly ownership: UploadOwnership;
  readonly limits: UploadLimitsSource;
  /** First key segment: the environment (`development`, `production`…). */
  readonly keyPrefix: string;
}

const MB = 1024 * 1024;

/** Step 1 of an upload: checks the request and returns a signed URL the browser PUTs the file to. */
export class UploadRequestService {
  constructor(private readonly d: UploadRequestDeps) {}

  /**
   * Who may call it depends on the purpose: photos need the visitor's cart (created when missing)
   * or their own order; slips their own order (signed-in customer); proofs a designer or owner;
   * catalogue images an owner. 60 requests an hour per IP, 30 photos an hour per cart.
   * @throws UnauthorizedError, ForbiddenError, NotFoundError, ValidationError (type or size),
   *   ConflictError (quota), RateLimitedError.
   */
  async requestUpload(rc: RequestContext, raw: unknown, cart: CartSession): Promise<SignedUploadDto> {
    const input = parseInput(RequestUploadInput, raw);
    const owner = await this.d.ownership.ownerForRequest(rc, input.purpose, input.owner, cart);
    await enforceRateLimit(this.d.rateLimiter, `upload:ip:${rc.ip ?? "unknown"}`, UPLOAD_RATE_LIMITS.perIp);
    if (owner.type === "cart") await enforceRateLimit(this.d.rateLimiter, `upload:cart:${owner.ref}`, UPLOAD_RATE_LIMITS.perCart);

    const limits = (await this.limits())[input.purpose];
    if (!limits.types.includes(input.contentType)) throw new ValidationError("This type of file isn't accepted here.", { contentType: ["Choose a JPEG, PNG or WebP image" + (limits.types.includes("application/pdf") ? " or a PDF." : ".")] });
    if (input.contentLength > limits.maxBytes) throw new ValidationError(`The file is larger than ${Math.floor(limits.maxBytes / MB)} MB.`, { contentLength: ["The file is too large."] });
    if ((await this.d.uploads.countLive(this.d.db, owner, input.purpose)) >= limits.perOwner) {
      throw new ConflictError(isCatalogImage(input.purpose)
        ? `The image library is full (${limits.perOwner} images).`
        : `You can add up to ${limits.perOwner} files here. Remove one to add another.`);
    }

    const now = this.d.clock.now();
    const id = this.d.random.uuid();
    const key = objectKey(this.d.keyPrefix, input.purpose, id, now);
    await this.d.tx.run((tx) => this.d.uploads.insert(tx, {
      id, key, purpose: input.purpose, status: "pending", declaredType: input.contentType, declaredBytes: input.contentLength,
      mime: null, bytes: null, width: null, height: null, sha256: null, thumbKey: null, originalName: input.originalName,
      ownerType: owner.type, ownerRef: owner.ref, rejectReason: null, deleteAfter: new Date(now.getTime() + PENDING_TTL_MS), createdAt: now, verifiedAt: null,
    }));
    const signed = await this.d.storage.signUpload({ bucket: "private", key }, { contentType: input.contentType, expiresInSeconds: limits.urlTtlSeconds });
    return { uploadId: id, url: signed.url, method: "PUT", headers: signed.headers, expiresAt: signed.expiresAt.toISOString() };
  }

  private async limits(): Promise<UploadLimits> {
    const { limits, invalid } = resolveLimits(await this.d.limits.uploadLimits(this.d.db));
    if (invalid) this.d.log.warn("uploads.limits_setting_invalid", {});
    return limits;
  }
}
