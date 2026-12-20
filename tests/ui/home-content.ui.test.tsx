import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Footer } from "@/components/layout/Footer";
import { CustomerReviews } from "@/features/home";
import { HomeSection } from "@/features/settings";

const IMAGE = { uploadId: "00000000-0000-4000-8000-000000000301", url: "/placeholders/sale.svg", name: "sale.jpg" };
const POPUP = { enabled: false, kind: "new_arrivals" as const, imageUploadId: null, alt: "", buttonLabel: "New arrivals", note: "" };
const values = {
  hero_banners: [],
  promo_popup: POPUP,
  special_offer: { eyebrow: "Limited time", title: "Special offers", text: "", imageUploadId: null },
  customer_reviews: [{ quote: "Beautiful frame", name: "Amanda P." }],
};

describe("customer feedback", () => {
  it("shows one comment at a time and changes it with the dots", async () => {
    const user = userEvent.setup();
    render(<CustomerReviews reviews={[{ quote: "Beautiful frame", name: "Amanda P." }, { quote: "So quick", name: "Ravi" }]} />);
    const hidden = () => [...document.querySelectorAll("figure")].map((f) => f.classList.contains("invisible"));
    expect(hidden()).toEqual([false, true]);
    await user.click(screen.getByRole("button", { name: "Show comment 2 of 2" }));
    expect(hidden()).toEqual([true, false]);
  });
});

describe("Settings → Home page", () => {
  it("saves the banner and the comments in order, leaving out empty rows", async () => {
    const user = userEvent.setup();
    const save = vi.fn(() => Promise.resolve({ ok: true as const, data: { changed: ["special_offer" as const] } }));
    render(<HomeSection values={values} library={[IMAGE]} imageUpload={null} save={save} />);
    await user.clear(screen.getByLabelText("Title"));
    await user.type(screen.getByLabelText("Title"), "Season sale");
    await user.selectOptions(screen.getByLabelText("Image"), IMAGE.uploadId);
    const add = screen.getByRole("button", { name: "Add a comment" });
    await user.click(add);
    await user.click(add);
    const second = within(screen.getByRole("group", { name: "Comment 2" }));
    await user.type(second.getByLabelText("What they said"), "So quick");
    await user.type(second.getByLabelText("Name"), "Ravi");
    await user.click(screen.getByRole("button", { name: "Move comment 2 up" }));
    await user.click(screen.getByRole("button", { name: "Save home page" }));
    expect(save).toHaveBeenCalledWith({
      section: "home",
      values: {
        hero_banners: [],
        promo_popup: POPUP,
        special_offer: { eyebrow: "Limited time", title: "Season sale", text: "", imageUploadId: IMAGE.uploadId },
        customer_reviews: [{ quote: "So quick", name: "Ravi" }, { quote: "Beautiful frame", name: "Amanda P." }],
      },
    });
    expect(await screen.findByText("Saved.")).toBeTruthy();
  });
});

describe("footer", () => {
  it("links only the social profiles the owner has set", () => {
    render(<Footer email="hello@example.com" phone="+94771234567" whatsapp="https://wa.me/94771234567" social={[{ network: "tiktok", url: "https://www.tiktok.com/@secretlife" }]} subscribe={vi.fn()} loadCheck={vi.fn()} />);
    const links = screen.getAllByRole("link", { name: /^Secret Life on/ });
    expect(links.map((a) => [a.getAttribute("aria-label"), a.getAttribute("href")])).toEqual([["Secret Life on TikTok", "https://www.tiktok.com/@secretlife"]]);
  });
});
