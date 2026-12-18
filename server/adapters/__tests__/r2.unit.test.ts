import { describe, expect, it, vi } from "vitest";
import { FakeClock } from "@/server/adapters/clock";
import { R2StorageAdapter } from "@/server/adapters/storage/r2";
import { InternalError } from "@/server/lib/errors";

const config = {
  accountId: "acc123",
  accessKeyId: "AKIDEXAMPLE",
  secretAccessKey: "wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY",
  buckets: { private: "sl-private", public: "sl-public" },
};
const ref = { bucket: "private", key: "photos/2026/abc.jpg" } as const;

function adapter(response: Response = new Response(null, { status: 200 })) {
  const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(response);
  return { fetchFn, r2: new R2StorageAdapter(config, new FakeClock("2026-02-14T03:00:00Z"), fetchFn) };
}

describe("R2StorageAdapter", () => {
  it("presigns an upload URL for the private bucket that expires when asked", async () => {
    const { r2 } = adapter();
    const signed = await r2.signUpload(ref, { contentType: "image/jpeg", expiresInSeconds: 600 });
    const url = new URL(signed.url);
    expect(url.host).toBe("acc123.r2.cloudflarestorage.com");
    expect(url.pathname).toBe("/sl-private/photos/2026/abc.jpg");
    expect(url.searchParams.get("X-Amz-Expires")).toBe("600");
    expect(url.searchParams.get("X-Amz-Signature")).toMatch(/^[0-9a-f]{64}$/);
    expect(url.searchParams.get("X-Amz-Date")).toBe("20260214T030000Z");
    expect(signed.headers).toEqual({ "content-type": "image/jpeg" });
    expect(signed.expiresAt.toISOString()).toBe("2026-02-14T03:10:00.000Z");
  });

  it("presigns downloads with a sanitised attachment name", async () => {
    const { r2 } = adapter();
    const url = new URL(await r2.signDownload(ref, { expiresInSeconds: 300, downloadName: 'proof "v2".jpg' }));
    expect(url.searchParams.get("response-content-disposition")).toBe('attachment; filename="proof__v2_.jpg"');
  });

  it("signs server-side requests with an Authorization header", async () => {
    const { r2, fetchFn } = adapter(new Response(new Uint8Array([1, 2, 3])));
    await expect(r2.get(ref)).resolves.toEqual(new Uint8Array([1, 2, 3]));
    const request = fetchFn.mock.calls[0]?.[0] as Request;
    expect(request.headers.get("authorization")).toContain("AWS4-HMAC-SHA256");
  });

  it("reads a byte range with a signed Range header", async () => {
    const { r2, fetchFn } = adapter(new Response(new Uint8Array([1, 2]), { status: 206 }));
    await expect(r2.getRange(ref, 0, 4095)).resolves.toEqual(new Uint8Array([1, 2]));
    const request = fetchFn.mock.calls[0]?.[0] as Request;
    expect(request.headers.get("range")).toBe("bytes=0-4095");
  });

  it("cuts the range itself when the server ignores Range", async () => {
    await expect(adapter(new Response(new Uint8Array([9, 8, 7, 6]))).r2.getRange(ref, 1, 2)).resolves.toEqual(new Uint8Array([8, 7]));
  });

  it("returns an empty range past the end and null for a missing object", async () => {
    await expect(adapter(new Response(null, { status: 416 })).r2.getRange(ref, 10, 20)).resolves.toEqual(new Uint8Array());
    await expect(adapter(new Response(null, { status: 404 })).r2.getRange(ref, 0, 1)).resolves.toBeNull();
  });

  it("returns null for missing objects", async () => {
    await expect(adapter(new Response(null, { status: 404 })).r2.get(ref)).resolves.toBeNull();
    await expect(adapter(new Response(null, { status: 404 })).r2.head(ref)).resolves.toBeNull();
  });

  it("reads size and type on head", async () => {
    const response = new Response(null, { headers: { "content-length": "2048", "content-type": "image/jpeg" } });
    await expect(adapter(response).r2.head(ref)).resolves.toEqual({ bytes: 2048, contentType: "image/jpeg" });
  });

  it("treats deleting a missing object as success", async () => {
    await expect(adapter(new Response(null, { status: 404 })).r2.delete(ref)).resolves.toBeUndefined();
  });

  it("throws InternalError on other failures", async () => {
    await expect(adapter(new Response(null, { status: 500 })).r2.put(ref, new Uint8Array([1]), { contentType: "image/jpeg" })).rejects.toThrow(
      InternalError,
    );
  });

  it.each(["../etc/passwd", "/abs", "Upper/Case.jpg", "a//b"])("refuses unsafe key %s", async (key) => {
    await expect(adapter().r2.get({ bucket: "private", key })).rejects.toThrow(RangeError);
  });
});
