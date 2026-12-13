import "server-only";
import { AwsClient } from "aws4fetch";
import type { Clock } from "@/server/adapters/clock";
import {
  assertSafeKey,
  type BucketName,
  type ObjectInfo,
  type ObjectRef,
  type SignedUpload,
  type StorageAdapter,
} from "@/server/adapters/storage/types";
import { InternalError } from "@/server/lib/errors";

export interface R2Config {
  readonly accountId: string;
  readonly accessKeyId: string;
  readonly secretAccessKey: string;
  readonly buckets: Readonly<Record<BucketName, string>>;
}

/**
 * Cloudflare R2 through its S3-compatible API, signed with aws4fetch (works on Workers).
 * Buckets stay private; browsers only ever get short-lived signed URLs.
 */
export class R2StorageAdapter implements StorageAdapter {
  private readonly client: AwsClient;

  constructor(
    private readonly config: R2Config,
    private readonly clock: Clock,
    private readonly fetchFn: typeof fetch = fetch,
  ) {
    this.client = new AwsClient({
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
      service: "s3",
      region: "auto",
    });
  }

  async head(ref: ObjectRef): Promise<ObjectInfo | null> {
    const response = await this.send(ref, { method: "HEAD" });
    if (response.status === 404) return null;
    this.assertOk(response, "head");
    return {
      bytes: Number(response.headers.get("content-length") ?? "0"),
      contentType: response.headers.get("content-type"),
    };
  }

  async get(ref: ObjectRef): Promise<Uint8Array | null> {
    const response = await this.send(ref, { method: "GET" });
    if (response.status === 404) return null;
    this.assertOk(response, "get");
    return new Uint8Array(await response.arrayBuffer());
  }

  async getRange(ref: ObjectRef, start: number, end: number): Promise<Uint8Array | null> {
    const response = await this.send(ref, { method: "GET", headers: { range: `bytes=${start}-${end}` } });
    if (response.status === 404) return null;
    if (response.status === 416) return new Uint8Array(); // The object is shorter than `start`.
    this.assertOk(response, "getRange");
    // 206 is the requested range; a 200 means the server ignored Range, so cut it here.
    const bytes = new Uint8Array(await response.arrayBuffer());
    return response.status === 206 ? bytes : bytes.subarray(start, end + 1);
  }

  async put(ref: ObjectRef, body: Uint8Array, options: { readonly contentType: string }): Promise<void> {
    const response = await this.send(ref, {
      method: "PUT",
      body: Uint8Array.from(body),
      headers: { "content-type": options.contentType },
    });
    this.assertOk(response, "put");
  }

  async delete(ref: ObjectRef): Promise<void> {
    const response = await this.send(ref, { method: "DELETE" });
    // S3 DELETE returns 204 for missing objects too, which keeps this idempotent.
    if (response.status !== 404) this.assertOk(response, "delete");
  }

  async signUpload(
    ref: ObjectRef,
    options: { readonly contentType: string; readonly expiresInSeconds: number },
  ): Promise<SignedUpload> {
    const headers = { "content-type": options.contentType };
    const url = await this.presign(ref, { method: "PUT", expiresInSeconds: options.expiresInSeconds, headers });
    const expiresAt = new Date(this.clock.now().getTime() + options.expiresInSeconds * 1000);
    return { url, method: "PUT", headers, expiresAt };
  }

  async signDownload(
    ref: ObjectRef,
    options: { readonly expiresInSeconds: number; readonly downloadName?: string },
  ): Promise<string> {
    const query = options.downloadName
      ? { "response-content-disposition": `attachment; filename="${options.downloadName.replace(/[^\w.-]/g, "_")}"` }
      : {};
    return this.presign(ref, { method: "GET", expiresInSeconds: options.expiresInSeconds, headers: {}, query });
  }

  private objectUrl(ref: ObjectRef): URL {
    assertSafeKey(ref.key);
    const bucket = this.config.buckets[ref.bucket];
    return new URL(`https://${this.config.accountId}.r2.cloudflarestorage.com/${bucket}/${ref.key}`);
  }

  private async presign(
    ref: ObjectRef,
    options: {
      readonly method: "GET" | "PUT";
      readonly expiresInSeconds: number;
      readonly headers: Record<string, string>;
      readonly query?: Record<string, string>;
    },
  ): Promise<string> {
    const url = this.objectUrl(ref);
    url.searchParams.set("X-Amz-Expires", String(options.expiresInSeconds));
    for (const [name, value] of Object.entries(options.query ?? {})) url.searchParams.set(name, value);
    const signed = await this.client.sign(new Request(url, { method: options.method, headers: options.headers }), {
      aws: { signQuery: true, datetime: this.amzDate() },
    });
    return signed.url;
  }

  private async send(ref: ObjectRef, init: RequestInit): Promise<Response> {
    const signed = await this.client.sign(this.objectUrl(ref).toString(), {
      ...init,
      aws: { datetime: this.amzDate() },
    });
    return this.fetchFn(signed);
  }

  private amzDate(): string {
    return this.clock.now().toISOString().replace(/[:-]|\.\d{3}/g, "");
  }

  private assertOk(response: Response, operation: string): void {
    if (!response.ok) throw new InternalError(`R2 ${operation} failed with HTTP ${response.status}`);
  }
}
