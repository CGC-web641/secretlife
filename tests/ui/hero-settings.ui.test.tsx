import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { UploadFailed, type Uploader } from "@/features/uploads";
// The fields take an uploader, which the settings page never passes, so the test imports them directly.
import { HeroBannersFields, type HeroBannerRow } from "@/features/settings/components/HeroBannersFields";

const file = (name: string) => new File(["x"], name, { type: "image/png" });
let rows: readonly HeroBannerRow[] = [];

function Harness({ uploader }: { uploader: Uploader }) {
  const [banners, setBanners] = useState<readonly HeroBannerRow[]>([]);
  useEffect(() => { rows = banners; }, [banners]);
  return <HeroBannersFields banners={banners} onChange={setBanners} library={[]} error={undefined} uploader={uploader} />;
}
const uploader = (): Uploader => ({ upload: vi.fn(async (f: File) => {
  if (f.name === "bad.png") throw new UploadFailed("That file isn't a picture.");
  return { uploadId: `id-${f.name}`, lowResolution: false };
}) });

describe("Settings → Home page → Top banners", () => {
  it("adds several files in the order they were chosen, skipping one that fails", async () => {
    const user = userEvent.setup();
    render(<Harness uploader={uploader()} />);
    await user.upload(screen.getByLabelText("Upload banners"), [file("1.png"), file("bad.png"), file("2.png")]);
    await screen.findByRole("group", { name: "Banner 2" });
    expect(rows.map((r) => r.imageUploadId)).toEqual(["id-1.png", "id-2.png"]);
    expect(screen.getByText("bad.png: That file isn't a picture.")).toBeTruthy();
  });

  it("describes, orders and removes banners, and takes a phone picture", async () => {
    const user = userEvent.setup();
    render(<Harness uploader={uploader()} />);
    await user.upload(screen.getByLabelText("Upload banners"), [file("1.png"), file("2.png"), file("3.png")]);
    const third = within(await screen.findByRole("group", { name: "Banner 3" }));
    await user.type(third.getByLabelText("What it says or shows"), "Sale");
    await user.upload(third.getByLabelText("Add a phone picture"), file("3-phone.png"));
    await third.findByText("Phone picture");
    await user.click(screen.getByRole("button", { name: "Move banner 3 up" }));
    await user.click(screen.getByRole("button", { name: "Move banner 1 down" }));
    await user.click(screen.getByRole("button", { name: "Remove banner 3" }));
    expect(rows.map(({ key: _key, ...row }) => row)).toEqual([
      { imageUploadId: "id-3.png", phoneImageUploadId: "id-3-phone.png", alt: "Sale" },
      { imageUploadId: "id-1.png", phoneImageUploadId: null, alt: "" },
    ]);
  });
});
