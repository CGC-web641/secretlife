import "server-only";
import type { UploadPurpose } from "@/shared/schemas/uploads";

/**
 * `{env}/{purpose}/{yyyy}/{mm}/{uuid}`: never the original file name (it can hold personal data
 * and unsafe characters). Months are UTC.
 */
export function objectKey(prefix: string, purpose: UploadPurpose, id: string, now: Date): string {
  const yyyy = now.getUTCFullYear();
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `${prefix}/${purpose}/${yyyy}/${mm}/${id}`;
}

/** The thumbnail sits next to the original: `…/{yyyy}/{mm}/thumb/{uuid}.webp`. */
export function thumbKey(key: string): string {
  const at = key.lastIndexOf("/");
  return `${key.slice(0, at)}/thumb/${key.slice(at + 1)}.webp`;
}
