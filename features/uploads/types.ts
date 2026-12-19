import type { UploadOwnerInput, UploadPurpose } from "@/shared/schemas/uploads";

/**
 * A photo (or slip) the customer picked. `url` is a local preview (`blob:`); the stored file is
 * private and never shown back to the customer. `uploadId` is the verified upload, or null when
 * the file is only held in the browser for now (the bank slip until the order exists, prompt 08).
 */
export type UploadedPhoto = {
  name: string;
  url: string;
  uploadId: string | null;
  /** A tiny `data:` copy, kept with a saved cart; `url` stops working when the page closes. */
  thumb?: string;
  /** Fewer than 150 pixels per inch at the chosen print size (the server's check). */
  lowResolution: boolean;
};

/** What a file is for and who it belongs to (the server checks both). */
export interface UploadTarget {
  readonly purpose: UploadPurpose;
  readonly owner: UploadOwnerInput;
  /** Print size in inches, so the server can warn about low resolution. */
  readonly printSize?: { readonly widthIn: number; readonly heightIn: number };
}

export interface UploadOutcome {
  readonly uploadId: string | null;
  readonly lowResolution: boolean;
}

/** Sends one file to storage. Components get it from `UploaderProvider`, so tests and other flows can swap it. */
export interface Uploader {
  upload(file: File, target: UploadTarget, onProgress: (fraction: number) => void): Promise<UploadOutcome>;
}

/** A failure the customer can read (the server's message, or ours). */
export class UploadFailed extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UploadFailed";
  }
}
