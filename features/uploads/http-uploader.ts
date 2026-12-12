import type { CompletedUploadDto, SignedUploadDto } from "@/shared/schemas/uploads";
import { prepareForUpload } from "./prepare";
import { UploadFailed, type Uploader, type UploadTarget } from "./types";

const GENERIC = "The upload didn't work. Please check your connection and try again.";

/** Where the sign and complete endpoints live: the storefront or the admin panel. */
export interface UploadEndpoints {
  readonly sign: string;
  readonly complete: string;
}

export const STORE_UPLOADS: UploadEndpoints = { sign: "/api/uploads/sign", complete: "/api/uploads/complete" };
export const STAFF_UPLOADS: UploadEndpoints = { sign: "/api/admin/uploads/sign", complete: "/api/admin/uploads/complete" };

async function postJson<T>(path: string, body: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, credentials: "same-origin", body: JSON.stringify(body) });
  } catch {
    throw new UploadFailed(GENERIC);
  }
  const json = (await response.json().catch(() => null)) as { data?: T; error?: { message?: string } } | null;
  if (response.ok && json?.data !== undefined) return json.data;
  throw new UploadFailed(json?.error?.message ?? GENERIC);
}

/** PUTs the file straight to storage, reporting progress (fetch can't report upload progress). */
function put(signed: SignedUploadDto, file: Blob, onProgress: (fraction: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(signed.method, signed.url);
    for (const [name, value] of Object.entries(signed.headers)) xhr.setRequestHeader(name, value);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) onProgress(event.loaded / event.total);
    };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new UploadFailed(GENERIC)));
    xhr.onerror = () => reject(new UploadFailed(GENERIC));
    xhr.onabort = () => reject(new UploadFailed(GENERIC));
    xhr.send(file);
  });
}

/**
 * The real uploader: prepares the file in the browser (HEIC → JPEG where it can, shrinks huge
 * photos), asks our server for a signed URL, PUTs the bytes to storage, then asks the server to
 * verify them. File bytes never pass through our server.
 */
export function createHttpUploader(endpoints: UploadEndpoints): Uploader {
  return {
    async upload(original: File, target: UploadTarget, onProgress) {
      const file = await prepareForUpload(original);
      const signed = await postJson<SignedUploadDto>(endpoints.sign, {
        purpose: target.purpose, owner: target.owner, contentType: file.type, contentLength: file.size, originalName: original.name.slice(0, 255) || "photo",
      });
      await put(signed, file, onProgress);
      onProgress(1);
      const done = await postJson<CompletedUploadDto>(endpoints.complete, { uploadId: signed.uploadId, ...(target.printSize ? { printSize: target.printSize } : {}) });
      return { uploadId: done.uploadId, lowResolution: done.quality?.lowResolution ?? false };
    },
  };
}

/**
 * Keeps the file in the browser only (the bank slip, until the order exists to attach it to;
 * TODO(prompt-08): upload it against the order after checkout).
 */
export const localOnlyUploader: Uploader = {
  async upload(_file, _target, onProgress) {
    onProgress(1);
    return { uploadId: null, lowResolution: false };
  },
};
