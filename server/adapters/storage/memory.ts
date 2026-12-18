import "server-only";
import type { Clock } from "@/server/adapters/clock";
import {
  assertSafeKey,
  type ObjectInfo,
  type ObjectRef,
  type SignedUpload,
  type StorageAdapter,
} from "@/server/adapters/storage/types";

interface StoredObject {
  readonly body: Uint8Array;
  readonly contentType: string;
}

/**
 * In-memory storage for tests and local development. Signed URLs use a `memory://` scheme
 * that browsers can't reach; local upload flows need R2 (dev bucket) or a dev-only route.
 */
export class MemoryStorageAdapter implements StorageAdapter {
  readonly objects = new Map<string, StoredObject>();

  constructor(private readonly clock: Clock) {}

  async head(ref: ObjectRef): Promise<ObjectInfo | null> {
    const object = this.objects.get(this.id(ref));
    return object ? { bytes: object.body.byteLength, contentType: object.contentType } : null;
  }

  async get(ref: ObjectRef): Promise<Uint8Array | null> {
    const object = this.objects.get(this.id(ref));
    return object ? Uint8Array.from(object.body) : null;
  }

  async getRange(ref: ObjectRef, start: number, end: number): Promise<Uint8Array | null> {
    const object = this.objects.get(this.id(ref));
    return object ? Uint8Array.from(object.body.subarray(start, end + 1)) : null;
  }

  async put(ref: ObjectRef, body: Uint8Array, options: { readonly contentType: string }): Promise<void> {
    this.objects.set(this.id(ref), { body: Uint8Array.from(body), contentType: options.contentType });
  }

  async delete(ref: ObjectRef): Promise<void> {
    this.objects.delete(this.id(ref));
  }

  async signUpload(
    ref: ObjectRef,
    options: { readonly contentType: string; readonly expiresInSeconds: number },
  ): Promise<SignedUpload> {
    const expiresAt = new Date(this.clock.now().getTime() + options.expiresInSeconds * 1000);
    return {
      url: `memory://${this.id(ref)}?expires=${expiresAt.getTime()}`,
      method: "PUT",
      headers: { "content-type": options.contentType },
      expiresAt,
    };
  }

  async signDownload(ref: ObjectRef, options: { readonly expiresInSeconds: number; readonly downloadName?: string }): Promise<string> {
    const expires = this.clock.now().getTime() + options.expiresInSeconds * 1000;
    // Like R2's response-content-disposition, so tests can see the name the file downloads as.
    const name = options.downloadName ? `&filename=${encodeURIComponent(options.downloadName)}` : "";
    return `memory://${this.id(ref)}?expires=${expires}${name}`;
  }

  private id(ref: ObjectRef): string {
    assertSafeKey(ref.key);
    return `${ref.bucket}/${ref.key}`;
  }
}
