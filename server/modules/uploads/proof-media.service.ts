import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { ProofPreviewRenderer } from "@/server/adapters/image/types";
import { PROOF_WATERMARK } from "@/server/adapters/image/watermark";
import type { Random } from "@/server/adapters/random";
import type { StorageAdapter } from "@/server/adapters/storage/types";
import type { DbOrTx } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { RequestContext } from "@/server/domain/request-context";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import { sha256Hex } from "@/server/lib/crypto";
import { InternalError, ValidationError } from "@/server/lib/errors";
import { previewKey } from "./domain/storage-keys";
import { DOWNLOAD_TTL_SECONDS } from "./media-access.service";
import type { UploadRecord, UploadRepository } from "./ports";

/** The longest side of a customer-facing proof preview. */
export const PROOF_PREVIEW_MAX = 1600;

export interface ProofMediaDeps {
  readonly db: DbOrTx;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly random: Random;
  readonly audit: AuditLog;
  readonly storage: StorageAdapter;
  readonly image: ProofPreviewRenderer;
  readonly uploads: UploadRepository;
}

const NOT_A_PROOF = "Upload the proof file for this order first.";

/**
 * Proof files for the proofs module (prompt 10) and order files for the customer portal. It never
 * checks who the caller is: the proofs and orders services authorize first, then call this.
 */
export class ProofMediaService {
  constructor(private readonly d: ProofMediaDeps) {}

  /**
   * Checks the staff upload is a verified proof of this order, then stores its watermarked WebP
   * preview (≤ 1600 px) as a new verified upload of the same order. PDFs get no preview (ADR 0017):
   * returns null for them.
   * @throws ValidationError when the upload isn't a verified proof of this order.
   */
  async createPreview(rc: RequestContext, input: { readonly uploadId: string; readonly orderId: string }): Promise<{ readonly previewUploadId: string | null; readonly mime: string }> {
    const source = await this.d.uploads.find(this.d.db, input.uploadId);
    if (!source || source.purpose !== "proof" || source.status !== "verified" || source.ownerType !== "order" || source.ownerRef !== input.orderId || !source.mime) {
      throw new ValidationError(NOT_A_PROOF, { uploadId: [NOT_A_PROOF] });
    }
    if (source.mime === "application/pdf") return { previewUploadId: null, mime: source.mime };
    const bytes = await this.d.storage.get({ bucket: "private", key: source.key });
    if (!bytes) throw new InternalError("Proof file missing from storage");
    const preview = await this.d.image.watermark(bytes, PROOF_WATERMARK, { maxDimension: PROOF_PREVIEW_MAX });
    const id = this.d.random.uuid();
    const key = previewKey(source.key);
    await this.d.storage.put({ bucket: "private", key }, preview.bytes, { contentType: "image/webp" });
    await this.d.tx.run(async (tx) => {
      await this.d.uploads.insert(tx, this.previewRecord(source, { id, key, bytes: preview.bytes, width: preview.info.width, height: preview.info.height, sha256: await sha256Hex(preview.bytes) }));
      await this.d.audit.record(tx, rc, { action: "media.proof_preview_created", entityType: "upload", entityId: id, details: { source: source.id } });
    });
    return { previewUploadId: id, mime: source.mime };
  }

  /**
   * A 10-minute link to a verified file of `orderId` (its original, or its thumbnail), or null when
   * the file is gone, isn't verified or belongs to another order. For pages that already checked
   * the customer owns the order.
   */
  async signOrderFile(input: { readonly uploadId: string; readonly orderId: string; readonly variant: "original" | "thumb" }): Promise<string | null> {
    const upload = await this.d.uploads.find(this.d.db, input.uploadId);
    if (upload?.status !== "verified" || upload.ownerType !== "order" || upload.ownerRef !== input.orderId) return null;
    const key = input.variant === "thumb" ? upload.thumbKey : upload.key;
    return key ? this.d.storage.signDownload({ bucket: "private", key }, { expiresInSeconds: DOWNLOAD_TTL_SECONDS }) : null;
  }

  private previewRecord(source: UploadRecord, file: { readonly id: string; readonly key: string; readonly bytes: Uint8Array; readonly width: number; readonly height: number; readonly sha256: string }): UploadRecord {
    const now = this.d.clock.now();
    return {
      id: file.id, key: file.key, purpose: "proof", status: "verified", declaredType: "image/webp", declaredBytes: file.bytes.byteLength,
      mime: "image/webp", bytes: file.bytes.byteLength, width: file.width, height: file.height, sha256: file.sha256, thumbKey: null, originalName: null,
      ownerType: "order", ownerRef: source.ownerRef, rejectReason: null, deleteAfter: source.deleteAfter, createdAt: now, verifiedAt: now,
    };
  }
}
