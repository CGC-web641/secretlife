import { describe, expect, it } from "vitest";
import { FakeImageProcessor } from "@/server/adapters/image/fake";
import { sniffImageFormat } from "@/server/adapters/image/types";

const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const WEBP = Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
const SVG = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>');

describe("sniffImageFormat", () => {
  it.each([
    [JPEG, "jpeg"],
    [PNG, "png"],
    [WEBP, "webp"],
  ])("detects %s from magic bytes", (bytes, format) => {
    expect(sniffImageFormat(bytes)).toBe(format);
  });

  it("rejects SVG, empty and truncated input", () => {
    expect(sniffImageFormat(SVG)).toBeNull();
    expect(sniffImageFormat(new Uint8Array())).toBeNull();
    expect(sniffImageFormat(WEBP.subarray(0, 6))).toBeNull();
  });
});

describe("FakeImageProcessor", () => {
  it("inspects real formats and rejects others", async () => {
    const images = new FakeImageProcessor({ width: 1000, height: 800 });
    await expect(images.inspect(PNG)).resolves.toEqual({ format: "png", width: 1000, height: 800 });
    await expect(images.inspect(SVG)).resolves.toBeNull();
  });

  it("scales the reported size down to maxDimension and records the call", async () => {
    const images = new FakeImageProcessor({ width: 4000, height: 2000 });
    const result = await images.reencode(JPEG, { format: "webp", maxDimension: 2000 });
    expect(result.info).toEqual({ format: "webp", width: 2000, height: 1000 });
    expect(images.reencoded).toHaveLength(1);
    await expect(images.reencode(JPEG, { format: "jpeg" })).resolves.toMatchObject({ info: { width: 4000 } });
  });
});
