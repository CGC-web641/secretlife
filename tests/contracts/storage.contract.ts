import { beforeEach, describe, expect, it } from "vitest";
import type { StorageAdapter } from "@/server/adapters/storage/types";

/** Behaviour every StorageAdapter must share (Liskov): run against each implementation. */
export function describeStorageContract(name: string, setup: () => Promise<StorageAdapter>, options: { skip?: boolean } = {}): void {
  describe.skipIf(options.skip === true)(`StorageAdapter contract: ${name}`, () => {
    let storage: StorageAdapter;
    // Unique per run so a real bucket can be shared between CI jobs.
    const key = (suffix: string): string => `contract-tests/${Date.now().toString(36)}/${suffix}`;

    beforeEach(async () => {
      storage = await setup();
    });

    it("stores an object and reads it back with its size and type", async () => {
      const ref = { bucket: "private", key: key("a.jpg") } as const;
      await storage.put(ref, new Uint8Array([1, 2, 3, 4]), { contentType: "image/jpeg" });
      await expect(storage.get(ref)).resolves.toEqual(new Uint8Array([1, 2, 3, 4]));
      await expect(storage.head(ref)).resolves.toEqual({ bytes: 4, contentType: "image/jpeg" });
      await storage.delete(ref);
    });

    it("reads a byte range, shorter at the end of the object", async () => {
      const ref = { bucket: "private", key: key("range.bin") } as const;
      await storage.put(ref, Uint8Array.from([0, 1, 2, 3, 4, 5, 6, 7]), { contentType: "application/octet-stream" });
      await expect(storage.getRange(ref, 0, 3)).resolves.toEqual(Uint8Array.from([0, 1, 2, 3]));
      await expect(storage.getRange(ref, 6, 4095)).resolves.toEqual(Uint8Array.from([6, 7]));
      await expect(storage.getRange({ bucket: "private", key: key("no-range.bin") }, 0, 3)).resolves.toBeNull();
      await storage.delete(ref);
    });

    it("returns null for an object that doesn't exist", async () => {
      const ref = { bucket: "private", key: key("missing.jpg") } as const;
      await expect(storage.get(ref)).resolves.toBeNull();
      await expect(storage.head(ref)).resolves.toBeNull();
    });

    it("deletes idempotently", async () => {
      const ref = { bucket: "private", key: key("b.jpg") } as const;
      await storage.put(ref, new Uint8Array([9]), { contentType: "image/jpeg" });
      await storage.delete(ref);
      await storage.delete(ref);
      await expect(storage.get(ref)).resolves.toBeNull();
    });

    it("signs uploads with the content type the browser must send", async () => {
      const signed = await storage.signUpload({ bucket: "private", key: key("c.jpg") }, { contentType: "image/png", expiresInSeconds: 600 });
      expect(signed.method).toBe("PUT");
      expect(signed.headers["content-type"]).toBe("image/png");
      expect(signed.url.length).toBeGreaterThan(0);
    });

    it("refuses keys that could escape the prefix", async () => {
      await expect(storage.get({ bucket: "private", key: "../secret" })).rejects.toThrow();
    });
  });
}
