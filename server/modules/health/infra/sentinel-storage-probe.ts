import "server-only";
import type { ObjectStore } from "@/server/adapters/storage/types";
import type { StorageProbe } from "../ports";

const SENTINEL = new TextEncoder().encode("ok\n");

/**
 * Heads a small sentinel object in the private bucket (`<env>/health/sentinel.txt`), writing it
 * first if it's missing, so the deep check proves R2 answers reads (and, the first time, writes).
 * The store is read on use, so building the health service opens no storage client.
 */
export class SentinelStorageProbe implements StorageProbe {
  constructor(private readonly deps: { readonly storage: Pick<ObjectStore, "head" | "put">; readonly storagePrefix: string }) {}

  async ping(): Promise<void> {
    const ref = { bucket: "private", key: `${this.deps.storagePrefix}/health/sentinel.txt` } as const;
    if (await this.deps.storage.head(ref)) return;
    await this.deps.storage.put(ref, SENTINEL, { contentType: "text/plain" });
    if (!(await this.deps.storage.head(ref))) throw new Error("storage sentinel missing after write");
  }
}
