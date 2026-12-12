import { describe, expect, it } from "vitest";
import { matchesDeclared, sniffFile } from "@/server/modules/uploads/domain/file-kind";
import { isLowResolution, MIN_PRINT_DPI } from "@/server/modules/uploads/domain/print-quality";
import { objectKey, thumbKey } from "@/server/modules/uploads/domain/storage-keys";
import { DEFAULT_UPLOAD_LIMITS, isCatalogImage, resolveLimits } from "@/server/modules/uploads/domain/upload-policy";
import { rejectMessage, REJECT_MESSAGES } from "@/server/modules/uploads/domain/rejection";
import { fileStart } from "@/tests/fixtures/images";

describe("isLowResolution (150 dpi rule)", () => {
  it("is fine at exactly 150 dpi and low one pixel under", () => {
    expect(MIN_PRINT_DPI).toBe(150);
    expect(isLowResolution({ width: 1800, height: 2400 }, { widthIn: 12, heightIn: 16 })).toBe(false);
    expect(isLowResolution({ width: 1799, height: 2400 }, { widthIn: 12, heightIn: 16 })).toBe(true);
    expect(isLowResolution({ width: 1800, height: 2399 }, { widthIn: 12, heightIn: 16 })).toBe(true);
  });

  it("compares long side with long side, so a landscape photo fits a portrait frame", () => {
    expect(isLowResolution({ width: 2400, height: 1800 }, { widthIn: 12, heightIn: 16 })).toBe(false);
    expect(isLowResolution({ width: 1800, height: 2400 }, { widthIn: 16, heightIn: 12 })).toBe(false);
  });

  it("handles square prints and phone-sized photos", () => {
    expect(isLowResolution({ width: 1500, height: 1500 }, { widthIn: 10, heightIn: 10 })).toBe(false);
    expect(isLowResolution({ width: 640, height: 480 }, { widthIn: 8, heightIn: 10 })).toBe(true);
  });
});

describe("upload limits setting", () => {
  it("uses the defaults when there is no setting", () => {
    expect(resolveLimits(null)).toEqual({ limits: DEFAULT_UPLOAD_LIMITS, invalid: false });
    expect(resolveLimits(undefined).limits.photo.maxBytes).toBe(25 * 1024 * 1024);
  });

  it("merges per-purpose overrides over the defaults", () => {
    const { limits, invalid } = resolveLimits({ photo: { perOwner: 20 }, slip: { maxBytes: 2 * 1024 * 1024, urlTtlSeconds: 600 } });
    expect(invalid).toBe(false);
    expect(limits.photo).toEqual({ ...DEFAULT_UPLOAD_LIMITS.photo, perOwner: 20 });
    expect(limits.slip).toEqual({ ...DEFAULT_UPLOAD_LIMITS.slip, maxBytes: 2 * 1024 * 1024, urlTtlSeconds: 600 });
    expect(limits.proof).toEqual(DEFAULT_UPLOAD_LIMITS.proof);
  });

  it("ignores the whole setting when any part is invalid, so a typo can't open the limits", () => {
    for (const bad of [{ photo: { maxBytes: 500 * 1024 * 1024 } }, { photo: { types: ["image/svg+xml"] } }, { video: {} }, "lots", [1]]) {
      expect(resolveLimits(bad)).toEqual({ limits: DEFAULT_UPLOAD_LIMITS, invalid: true });
    }
  });

  it("never lets the setting change the accepted types", () => {
    expect(DEFAULT_UPLOAD_LIMITS.photo.types).not.toContain("image/svg+xml");
    expect(DEFAULT_UPLOAD_LIMITS.product_image.types).not.toContain("application/pdf");
  });

  it("treats only product and category images as catalogue images", () => {
    expect(["photo", "slip", "proof", "product_image", "category_image"].filter((p) => isCatalogImage(p as never))).toEqual(["product_image", "category_image"]);
  });
});

describe("file kinds", () => {
  it("recognises images and PDFs by their magic bytes", () => {
    expect(sniffFile(fileStart("jpeg"))).toEqual({ kind: "image", format: "jpeg" });
    expect(sniffFile(fileStart("png"))).toEqual({ kind: "image", format: "png" });
    expect(sniffFile(fileStart("webp"))).toEqual({ kind: "image", format: "webp" });
    expect(sniffFile(fileStart("heic"))).toEqual({ kind: "image", format: "heic" });
    expect(sniffFile(fileStart("pdf"))).toEqual({ kind: "pdf" });
    expect(sniffFile(fileStart("text"))).toBeNull();
    expect(sniffFile(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
  });

  it("matches the declared type against the real bytes", () => {
    expect(matchesDeclared({ kind: "image", format: "jpeg" }, "image/jpeg")).toBe(true);
    expect(matchesDeclared({ kind: "image", format: "heic" }, "image/heif")).toBe(true);
    expect(matchesDeclared({ kind: "pdf" }, "application/pdf")).toBe(true);
    expect(matchesDeclared({ kind: "image", format: "png" }, "image/jpeg")).toBe(false);
    expect(matchesDeclared({ kind: "pdf" }, "image/jpeg")).toBe(false);
    expect(matchesDeclared({ kind: "image", format: "jpeg" }, "text/plain")).toBe(false);
  });
});

describe("storage keys", () => {
  it("builds {env}/{purpose}/{yyyy}/{mm}/{uuid} in UTC", () => {
    expect(objectKey("production", "photo", "abc", new Date("2026-12-31T20:00:00.000Z"))).toBe("production/photo/2026/12/abc");
    expect(objectKey("test", "slip", "abc", new Date("2027-01-01T00:00:00.000Z"))).toBe("test/slip/2027/01/abc");
  });

  it("puts the thumbnail next to the original", () => {
    expect(thumbKey("production/photo/2026/12/abc")).toBe("production/photo/2026/12/thumb/abc.webp");
  });
});

describe("rejection messages", () => {
  it("falls back to a generic message for an unknown or missing reason", () => {
    expect(rejectMessage("too_small")).toBe(REJECT_MESSAGES.too_small);
    expect(rejectMessage("something internal")).toBe(REJECT_MESSAGES.unreadable);
    expect(rejectMessage(null)).toBe(REJECT_MESSAGES.unreadable);
  });
});
