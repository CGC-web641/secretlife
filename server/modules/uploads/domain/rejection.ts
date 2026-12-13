import "server-only";

export type RejectReason = "missing" | "size_mismatch" | "unrecognised" | "type_mismatch" | "undecodable" | "too_small" | "too_large" | "unreadable";

/** What the customer reads. Never internals; the reason code goes to `reject_reason`. */
export const REJECT_MESSAGES: Readonly<Record<RejectReason, string>> = {
  missing: "We didn't receive your file. Please try again.",
  size_mismatch: "The upload didn't finish. Please try again.",
  unrecognised: "This file isn't an image or PDF we can use. Please choose a JPEG, PNG or WebP image.",
  type_mismatch: "This file's contents don't match its type. Please choose another file.",
  undecodable: "We can't read HEIC photos yet. Please choose a JPEG (on iPhone: Settings › Camera › Formats › Most Compatible).",
  too_small: "This image is too small to print well. Please choose one at least 200 pixels on each side.",
  too_large: "This image is too large. Please choose one at most 12,000 pixels on each side.",
  unreadable: "We couldn't read this image. It may be damaged; please try another.",
};

const isReason = (value: string): value is RejectReason => value in REJECT_MESSAGES;

export function rejectMessage(reason: string | null): string {
  return reason !== null && isReason(reason) ? REJECT_MESSAGES[reason] : REJECT_MESSAGES.unreadable;
}

/** Thrown inside verification; the completion service turns it into a rejected row and a ValidationError. */
export class UploadRejection extends Error {
  constructor(readonly reason: RejectReason) {
    super(REJECT_MESSAGES[reason]);
    this.name = "UploadRejection";
  }
}
