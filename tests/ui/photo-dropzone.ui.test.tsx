import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { PhotoDropzone } from "@/components/store/PhotoDropzone";
import type { UploadedPhoto } from "@/components/store/CartProvider";
import { imageFile } from "./helpers";

function Slot({ initial = null }: { initial?: UploadedPhoto | null }) {
  const [photo, setPhoto] = useState<UploadedPhoto | null>(initial);
  return <PhotoDropzone index={1} photo={photo} onChange={setPhoto} />;
}

describe("PhotoDropzone", () => {
  it("starts as an empty upload slot", () => {
    render(<Slot />);
    expect(screen.getByLabelText("Upload photo 2")).toBeTruthy();
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.queryByRole("button", { name: "Remove photo 2" })).toBeNull();
  });

  it("accepts an image file and shows a preview with its name", async () => {
    const user = userEvent.setup();
    render(<Slot />);

    await user.upload(screen.getByLabelText("Upload photo 2"), imageFile("beach.jpg"));

    expect(screen.getByRole("img", { name: "Photo 2: beach.jpg" })).toBeTruthy();
    expect(screen.getByText("beach.jpg")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Replace photo 2" })).toBeTruthy();
  });

  it("ignores a file that is not an image", async () => {
    const user = userEvent.setup({ applyAccept: false });
    render(<Slot />);

    await user.upload(screen.getByLabelText("Upload photo 2"), new File(["x"], "notes.pdf", { type: "application/pdf" }));

    expect(screen.queryByRole("img")).toBeNull();
  });

  it("warns when the photo is low resolution", async () => {
    const user = userEvent.setup();
    render(<Slot />);

    await user.upload(screen.getByLabelText("Upload photo 2"), imageFile("small.jpg", 50_000));

    expect(screen.getByText(/Low resolution, may print blurry/)).toBeTruthy();
  });

  it("removes the photo and returns to the empty slot", async () => {
    const user = userEvent.setup();
    render(<Slot />);
    await user.upload(screen.getByLabelText("Upload photo 2"), imageFile("beach.jpg"));

    await user.click(screen.getByRole("button", { name: "Remove photo 2" }));

    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByLabelText("Upload photo 2")).toBeTruthy();
  });

  it("replaces the photo with a new file", async () => {
    const user = userEvent.setup();
    render(<Slot />);
    await user.upload(screen.getByLabelText("Upload photo 2"), imageFile("first.jpg"));

    await user.upload(screen.getByLabelText("Replace photo 2", { selector: "input" }), imageFile("second.jpg"));

    expect(screen.getByRole("img", { name: "Photo 2: second.jpg" })).toBeTruthy();
    expect(screen.queryByText("first.jpg")).toBeNull();
  });
});
