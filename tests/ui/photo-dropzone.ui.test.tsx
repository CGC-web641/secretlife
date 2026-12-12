import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { useState } from "react";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { PhotoDropzone, type UploadedPhoto, type UploadTarget } from "@/features/uploads";
import { imageFile } from "./helpers";

// The real uploader (sign → PUT to storage → complete) against a mocked network.
const ORIGIN = window.location.origin;
const BUCKET = "https://bucket.example.test";
const UPLOAD_ID = "8f9a2b4c-1d2e-4f3a-9b8c-7d6e5f4a3b2c";

const requests: { path: string; body: unknown }[] = [];
let quality: { lowResolution: boolean } | null = { lowResolution: false };
let completeError: { status: number; message: string } | null = null;
let signError: { status: number; message: string } | null = null;
let holdPut: Promise<void> | null = null;

/** The bucket's CORS rule (docs/r2-cors.md): our origin may PUT with a Content-Type header. */
const CORS = { "Access-Control-Allow-Origin": ORIGIN, "Access-Control-Allow-Methods": "PUT", "Access-Control-Allow-Headers": "content-type" };

const server = setupServer(
  http.options(`${BUCKET}/test/photo/2026/12/:id`, () => new HttpResponse(null, { status: 204, headers: CORS })),
  http.post(`${ORIGIN}/api/uploads/sign`, async ({ request }) => {
    requests.push({ path: "sign", body: await request.json() });
    if (signError) return HttpResponse.json({ error: { code: "CONFLICT", message: signError.message, requestId: "r1" } }, { status: signError.status });
    return HttpResponse.json({ data: { uploadId: UPLOAD_ID, url: `${BUCKET}/test/photo/2026/12/${UPLOAD_ID}?sig=abc`, method: "PUT", headers: { "content-type": "image/jpeg" }, expiresAt: "2026-12-12T08:05:00.000Z" } });
  }),
  http.put(`${BUCKET}/test/photo/2026/12/:id`, async ({ request }) => {
    requests.push({ path: "put", body: request.headers.get("content-type") });
    if (holdPut) await holdPut;
    return new HttpResponse(null, { status: 200, headers: CORS });
  }),
  http.post(`${ORIGIN}/api/uploads/complete`, async ({ request }) => {
    requests.push({ path: "complete", body: await request.json() });
    if (completeError) return HttpResponse.json({ error: { code: "VALIDATION", message: completeError.message, requestId: "r2" } }, { status: completeError.status });
    return HttpResponse.json({ data: { uploadId: UPLOAD_ID, mime: "image/jpeg", width: 2400, height: 3000, quality } });
  }),
);

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => {
  server.resetHandlers();
  requests.length = 0;
  quality = { lowResolution: false };
  completeError = null;
  signError = null;
  holdPut = null;
  latest = null;
});
afterAll(() => server.close());

const TARGET: UploadTarget = { purpose: "photo", owner: { type: "cart" }, printSize: { widthIn: 12, heightIn: 16 } };
let latest: UploadedPhoto | null = null;

function Slot({ initial = null }: { initial?: UploadedPhoto | null }) {
  const [photo, setPhoto] = useState<UploadedPhoto | null>(initial);
  const change = (next: UploadedPhoto | null) => {
    latest = next;
    setPhoto(next);
  };
  return <PhotoDropzone index={1} photo={photo} target={TARGET} onChange={change} />;
}

const upload = async (file = imageFile("beach.jpg")) => {
  const user = userEvent.setup();
  render(<Slot />);
  await user.upload(screen.getByLabelText("Upload photo 2"), file);
  return user;
};

describe("PhotoDropzone", () => {
  it("starts as an empty upload slot", () => {
    render(<Slot />);
    expect(screen.getByLabelText("Upload photo 2")).toBeTruthy();
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.queryByRole("button", { name: "Remove photo 2" })).toBeNull();
  });

  it("signs, PUTs the file to storage, completes, then shows the preview with its name", async () => {
    await upload();
    expect(await screen.findByRole("img", { name: "Photo 2: beach.jpg" })).toBeTruthy();
    expect(screen.getByText("beach.jpg")).toBeTruthy();
    expect(requests).toEqual([
      { path: "sign", body: { purpose: "photo", owner: { type: "cart" }, contentType: "image/jpeg", contentLength: 500_000, originalName: "beach.jpg" } },
      { path: "put", body: "image/jpeg" },
      { path: "complete", body: { uploadId: UPLOAD_ID, printSize: { widthIn: 12, heightIn: 16 } } },
    ]);
    expect(latest).toMatchObject({ name: "beach.jpg", uploadId: UPLOAD_ID, lowResolution: false });
    expect(screen.getByText("Photo 2 uploaded")).toBeTruthy();
  });

  it("shows a progress bar while the file is uploading", async () => {
    let release = () => {};
    holdPut = new Promise((resolve) => { release = resolve; });
    await upload();
    expect(await screen.findByRole("progressbar", { name: "Uploading photo 2" })).toBeTruthy();
    expect(screen.getByLabelText("Upload photo 2")).toHaveProperty("disabled", true);
    await act(async () => release());
    expect(await screen.findByRole("img", { name: "Photo 2: beach.jpg" })).toBeTruthy();
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("warns when the server says the photo is low resolution for the size", async () => {
    quality = { lowResolution: true };
    await upload();
    expect(await screen.findByText(/Low resolution for this size/)).toBeTruthy();
    expect(latest?.lowResolution).toBe(true);
  });

  it("shows the server's reason for a rejected file and retries it", async () => {
    completeError = { status: 400, message: "This file isn't an image or PDF we can use." };
    const user = await upload();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("This file isn't an image or PDF we can use.");
    expect(screen.queryByRole("img")).toBeNull();
    expect(latest).toBeNull();

    completeError = null;
    await user.click(screen.getByRole("button", { name: "Retry photo 2" }));
    expect(await screen.findByRole("img", { name: "Photo 2: beach.jpg" })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows the quota message when the server refuses to sign", async () => {
    signError = { status: 409, message: "You can add up to 40 files here. Remove one to add another." };
    await upload();
    expect((await screen.findByRole("alert")).textContent).toContain("You can add up to 40 files here.");
    expect(requests.map((r) => r.path)).toEqual(["sign"]);
  });

  it("reports a network failure in plain words", async () => {
    server.use(http.put(`${BUCKET}/test/photo/2026/12/:id`, () => HttpResponse.error()));
    await upload();
    expect((await screen.findByRole("alert")).textContent).toContain("check your connection");
  });

  it("ignores a file that is not an image", async () => {
    const user = userEvent.setup({ applyAccept: false });
    render(<Slot />);
    await user.upload(screen.getByLabelText("Upload photo 2"), new File(["x"], "notes.pdf", { type: "application/pdf" }));
    expect(requests).toEqual([]);
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("removes the photo and returns to the empty slot", async () => {
    const user = await upload();
    await screen.findByRole("img", { name: "Photo 2: beach.jpg" });
    await user.click(screen.getByRole("button", { name: "Remove photo 2" }));
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByLabelText("Upload photo 2")).toBeTruthy();
  });

  it("replaces the photo with a new file", async () => {
    const user = await upload(imageFile("first.jpg"));
    await screen.findByRole("img", { name: "Photo 2: first.jpg" });
    await user.upload(screen.getByLabelText("Replace photo 2", { selector: "input" }), imageFile("second.jpg"));
    await waitFor(() => expect(screen.getByRole("img", { name: "Photo 2: second.jpg" })).toBeTruthy());
    expect(screen.queryByText("first.jpg")).toBeNull();
  });
});
