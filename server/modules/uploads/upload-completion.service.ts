import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { ObjectStore } from "@/server/adapters/storage/types";
import type { DbOrTx } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { RequestContext } from "@/server/domain/request-context";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import { sha256Hex } from "@/server/lib/crypto";
import { NotFoundError, ValidationError } from "@/server/lib/errors";
import { parseInput } from "@/server/lib/validation";
import { CompleteUploadInput, type CompletedUploadDto, type PrintSizeInput } from "@/shared/schemas/uploads";
import { matchesDeclared, sniffFile, type FileKind } from "./domain/file-kind";
import { isLowResolution } from "./domain/print-quality";
import { PURPOSE_RULES } from "./domain/purpose-rules";
import { CART_PHOTO_TTL_MS } from "./domain/upload-policy";
import { rejectMessage, UploadRejection } from "./domain/rejection";
import { thumbKey } from "./domain/storage-keys";
import type { CartSession, UploadRecord, UploadRepository } from "./ports";
import type { UploadOwnership } from "./upload-ownership";
import type { FileVerifier, VerifiedFile } from "./verifiers";

export interface UploadCompletionDeps {
  readonly db: DbOrTx;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly audit: AuditLog;
  readonly storage: ObjectStore;
  readonly uploads: UploadRepository;
  readonly ownership: UploadOwnership;
  readonly verifiers: readonly FileVerifier[];
}

/** Magic bytes and the image header fit well inside the first 4 KiB. */
const SNIFF_BYTES = 4096;

/**
 * Step 2 of an upload, called by the browser after its PUT: checks the stored object really is
 * what was declared, re-encodes images (stripping EXIF and GPS), writes a thumbnail and marks the
 * row verified. Any failure rejects the upload and deletes the object. Idempotent.
 */
export class UploadCompletionService {
  constructor(private readonly d: UploadCompletionDeps) {}

  /**
   * Only the uploader may complete: the same cart, the order's customer, or the staff member.
   * @throws NotFoundError, UnauthorizedError, ForbiddenError, ValidationError (rejected file, with a
   *   message for the customer).
   */
  async completeUpload(rc: RequestContext, raw: unknown, cart: CartSession): Promise<CompletedUploadDto> {
    const input = parseInput(CompleteUploadInput, raw);
    const upload = await this.d.uploads.find(this.d.db, input.uploadId);
    if (!upload || upload.status === "deleted") throw new NotFoundError();
    await this.d.ownership.assertCanComplete(rc, upload, cart);
    if (upload.status === "verified") return this.dto(upload, input.printSize);
    if (upload.status === "rejected") throw new ValidationError(rejectMessage(upload.rejectReason));

    let file: VerifiedFile;
    try {
      file = await this.verify(upload);
    } catch (error) {
      if (error instanceof UploadRejection) await this.reject(rc, upload, error);
      throw error instanceof UploadRejection ? new ValidationError(error.message) : error;
    }
    return this.dto(await this.store(rc, upload, file), input.printSize);
  }

  private async verify(upload: UploadRecord): Promise<VerifiedFile> {
    const ref = { bucket: "private", key: upload.key } as const;
    const head = await this.d.storage.head(ref);
    if (!head) throw new UploadRejection("missing");
    if (head.bytes !== upload.declaredBytes) throw new UploadRejection("size_mismatch");
    const file = sniffFile((await this.d.storage.getRange(ref, 0, SNIFF_BYTES - 1)) ?? new Uint8Array());
    if (!file) throw new UploadRejection("unrecognised");
    if (!matchesDeclared(file, upload.declaredType)) throw new UploadRejection("type_mismatch");
    const bytes = await this.d.storage.get(ref);
    if (!bytes) throw new UploadRejection("missing");
    return this.verifier(file).verify(bytes, file, PURPOSE_RULES[upload.purpose]);
  }

  private verifier(file: FileKind): FileVerifier {
    const verifier = this.d.verifiers.find((v) => v.kind === file.kind);
    if (!verifier) throw new UploadRejection("unrecognised");
    return verifier;
  }

  /** Writes the clean file (and thumbnail) where the purpose keeps it, then marks the row verified. */
  private async store(rc: RequestContext, upload: UploadRecord, file: VerifiedFile): Promise<UploadRecord> {
    const bucket = PURPOSE_RULES[upload.purpose].bucket;
    const thumb = file.thumbnail ? thumbKey(upload.key) : null;
    await this.d.storage.put({ bucket, key: upload.key }, file.body, { contentType: file.mime });
    if (thumb && file.thumbnail) await this.d.storage.put({ bucket, key: thumb }, file.thumbnail, { contentType: "image/webp" });
    if (bucket !== "private") await this.d.storage.delete({ bucket: "private", key: upload.key });
    const now = this.d.clock.now();
    const deleteAfter = upload.ownerType === "cart" ? new Date(now.getTime() + CART_PHOTO_TTL_MS) : null;
    const fields = { mime: file.mime, bytes: file.body.byteLength, width: file.width, height: file.height, sha256: await sha256Hex(file.body), thumbKey: thumb, verifiedAt: now, deleteAfter };
    const changed = await this.d.tx.run(async (tx) => {
      const ok = await this.d.uploads.markVerified(tx, upload.id, fields);
      if (ok) await this.d.audit.record(tx, rc, { action: "media.verified", entityType: "upload", entityId: upload.id, details: { purpose: upload.purpose, mime: file.mime, bytes: fields.bytes } });
      return ok;
    });
    // Another request finished first: report what it stored.
    if (!changed) return this.current(upload.id);
    return { ...upload, ...fields, status: "verified" };
  }

  private async reject(rc: RequestContext, upload: UploadRecord, rejection: UploadRejection): Promise<void> {
    await this.d.storage.delete({ bucket: "private", key: upload.key });
    await this.d.tx.run(async (tx) => {
      if (!(await this.d.uploads.markRejected(tx, upload.id, rejection.reason))) return;
      await this.d.audit.record(tx, rc, { action: "media.rejected", entityType: "upload", entityId: upload.id, details: { purpose: upload.purpose, reason: rejection.reason } });
    });
  }

  private async current(id: string): Promise<UploadRecord> {
    const upload = await this.d.uploads.find(this.d.db, id);
    if (!upload || upload.status === "deleted") throw new NotFoundError();
    if (upload.status !== "verified") throw new ValidationError(rejectMessage(upload.rejectReason));
    return upload;
  }

  private dto(upload: UploadRecord, printSize: PrintSizeInput | undefined): CompletedUploadDto {
    const { width, height } = upload;
    const measurable = printSize !== undefined && width !== null && height !== null;
    return {
      uploadId: upload.id, mime: upload.mime ?? upload.declaredType, width, height,
      quality: measurable ? { lowResolution: isLowResolution({ width, height }, printSize) } : null,
    };
  }
}
