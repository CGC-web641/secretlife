import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ProductReviews, ReviewModeration, type ReviewFormActions } from "@/features/reviews";
import type { MyReviewDto, ProductReviewsDto, ReviewDto } from "@/shared/schemas/reviews";
import { CustomerActions, type CustomerActionSet } from "@/features/customers-admin";
import type { AdminCustomerRowDto } from "@/shared/schemas/admin-customers";
import { navigation } from "../setup/navigation-mock";

const ok = <T,>(data: T) => Promise.resolve({ ok: true as const, data });
const fail = (message: string) => Promise.resolve({ ok: false as const, error: { code: "VALIDATION" as const, message } });
const PRODUCT = "00000000-0000-4000-8000-0000000000aa";
const REVIEW: ReviewDto = { id: "00000000-0000-4000-8000-000000000001", rating: 5, comment: "Beautiful frame.", authorName: "Nimali P.", verifiedBuyer: true, date: "2026-12-20T04:30:00.000Z" };
const DATA: ProductReviewsDto = { count: 3, average: 4.3, distribution: [1, 2, 0, 0, 0], reviews: [REVIEW, { ...REVIEW, id: "00000000-0000-4000-8000-000000000002", rating: 4, comment: null, authorName: "Kasun", verifiedBuyer: false }] };
const EMPTY: ProductReviewsDto = { count: 0, average: null, distribution: [0, 0, 0, 0, 0], reviews: [] };

function actions(mine: MyReviewDto, save: ReviewFormActions["save"] = (input) => ok({ ...REVIEW, rating: Number(input.rating), comment: typeof input.comment === "string" ? input.comment : null })) {
  return { loadMine: vi.fn<ReviewFormActions["loadMine"]>(() => ok(mine)), save: vi.fn<ReviewFormActions["save"]>(save) };
}
const section = (a: ReviewFormActions, data = DATA) => render(<ProductReviews productId={PRODUCT} slug="classic-frame" data={data} actions={a} />);
const SIGNED_IN: MyReviewDto = { signedIn: true, verified: true, review: null };

describe("product page reviews", () => {
  it("shows the average, the star counts and each review with a Verified buyer badge", async () => {
    section(actions({ signedIn: false }));
    expect(screen.getByRole("heading", { name: "Reviews" })).toBeTruthy();
    expect(screen.getByText("4.3")).toBeTruthy();
    expect(screen.getByText(/Rated 4.3 out of 5/)).toBeTruthy();
    const counts = within(screen.getByRole("list", { name: "Reviews by stars" })).getAllByRole("listitem");
    expect(counts.map((li) => li.textContent)).toEqual(["5 stars1", "4 stars2", "3 stars0", "2 stars0", "1 star0"]);
    const items = within(screen.getByRole("list", { name: "Customer reviews" })).getAllByRole("listitem");
    expect(within(items[0] as HTMLElement).getByText("Verified buyer")).toBeTruthy();
    expect(within(items[1] as HTMLElement).queryByText("Verified buyer")).toBeNull();
    expect(screen.getByText("Beautiful frame.")).toBeTruthy();
    await screen.findByText(/to rate this product/);
  });

  it("invites the first review when there are none", async () => {
    section(actions({ signedIn: false }), EMPTY);
    expect(screen.getByText(/No reviews yet/)).toBeTruthy();
    await screen.findByText(/to rate this product/);
  });

  it("sends a signed-out visitor to sign in and back to this product", async () => {
    section(actions({ signedIn: false }));
    const link = await screen.findByRole("link", { name: "Sign in" });
    expect(link.getAttribute("href")).toBe("/login?returnTo=%2Fproducts%2Fclassic-frame");
    expect(screen.queryByRole("form", { name: "Write a review" })).toBeNull();
  });

  it("asks an unverified customer to verify first", async () => {
    section(actions({ signedIn: true, verified: false, review: null }));
    expect(await screen.findByRole("link", { name: "verify your email address" })).toBeTruthy();
  });

  it("posts stars alone with one tap, then refreshes the page", async () => {
    const user = userEvent.setup();
    const a = actions(SIGNED_IN);
    section(a);
    await user.click(await screen.findByRole("radio", { name: /4 stars, Very good/ }));
    expect(screen.getByText("Very good")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Post review" }));
    expect(a.save).toHaveBeenCalledWith({ productId: PRODUCT, rating: 4 });
    expect(await screen.findByText(/Your review is on the page/)).toBeTruthy();
    expect(navigation.router.refresh).toHaveBeenCalled();
  });

  it("needs a star before posting", async () => {
    const user = userEvent.setup();
    const a = actions(SIGNED_IN);
    section(a);
    await user.click(await screen.findByRole("button", { name: "Post review" }));
    expect((await screen.findByText("Choose from 1 to 5 stars.")).getAttribute("role")).toBe("alert");
    expect(a.save).not.toHaveBeenCalled();
  });

  // Arrow keys between radios are the browser's own behaviour (jsdom can't emulate it): what makes
  // them work is one named radio group inside a labelled fieldset.
  it("is one labelled radio group, so keyboards and screen readers work as usual", async () => {
    section(actions(SIGNED_IN));
    const group = await screen.findByRole("group", { name: "Your rating" });
    const radios = within(group).getAllByRole("radio");
    expect(radios.map((r) => r.getAttribute("name"))).toEqual(Array(5).fill("rating"));
    expect(radios.map((r) => r.getAttribute("aria-label") ?? r.closest("label")?.textContent)).toEqual(["1 star, Poor", "2 stars, Fair", "3 stars, Good", "4 stars, Very good", "5 stars, Excellent"]);
  });

  it("fills the form with the customer's own review and updates it with words", async () => {
    const user = userEvent.setup();
    const a = actions({ signedIn: true, verified: true, review: { rating: 2, comment: "Late.", status: "visible" } });
    section(a);
    expect(await screen.findByRole("heading", { name: "Your review" })).toBeTruthy();
    expect((screen.getByRole("radio", { name: /2 stars/ }) as HTMLInputElement).checked).toBe(true);
    const box = screen.getByLabelText(/Tell us more/);
    await user.clear(box);
    await user.type(box, "Arrived late but lovely.");
    await user.click(screen.getByRole("radio", { name: /5 stars/ }));
    await user.click(screen.getByRole("button", { name: "Update review" }));
    expect(a.save).toHaveBeenCalledWith({ productId: PRODUCT, rating: 5, comment: "Arrived late but lovely." });
    expect(await screen.findByText(/Your review was updated/)).toBeTruthy();
  });

  it("tells the author when the shop hid their review, and shows a server refusal", async () => {
    const user = userEvent.setup();
    section(actions({ signedIn: true, verified: true, review: { rating: 1, comment: null, status: "hidden" } }, () => fail("Please log in to continue.")));
    expect(await screen.findByText(/The shop has hidden your review/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Update review" }));
    expect((await screen.findByText("Please log in to continue.")).getAttribute("role")).toBe("alert");
  });
});

describe("Admin → Reviews", () => {
  it("hides a review and shows it again", async () => {
    const user = userEvent.setup();
    const setHidden = vi.fn(() => ok(null));
    render(<ReviewModeration reviewId={REVIEW.id} status="visible" setHidden={setHidden} />);
    await user.click(screen.getByRole("button", { name: "Hide" }));
    expect(setHidden).toHaveBeenLastCalledWith({ reviewId: REVIEW.id, hidden: true });
    await user.click(await screen.findByRole("button", { name: "Show again" }));
    expect(setHidden).toHaveBeenLastCalledWith({ reviewId: REVIEW.id, hidden: false });
  });
});

describe("Admin → Customers ban", () => {
  const CUSTOMER: AdminCustomerRowDto = { id: "00000000-0000-4000-8000-0000000000cc", fullName: "Nimali Perera", email: "nimali@example.test", status: "active", banReason: null, verified: true, createdAt: REVIEW.date, lastLoginAt: null };
  const set = (setDisabled: CustomerActionSet["setDisabled"]): CustomerActionSet => ({ setDisabled, exportData: () => ok({}), deleteAccount: () => ok(null) });

  it("bans with a reason, then lifts the ban", async () => {
    const user = userEvent.setup();
    const setDisabled = vi.fn<CustomerActionSet["setDisabled"]>(({ disabled, reason }) => ok({ ...CUSTOMER, status: disabled ? "disabled" : "active", banReason: typeof reason === "string" ? reason : null }));
    render(<CustomerActions customer={CUSTOMER} actions={set(setDisabled)} />);
    const ban = screen.getByRole("button", { name: "Ban customer" });
    expect((ban as HTMLButtonElement).disabled).toBe(true);
    await user.type(screen.getByLabelText("Ban this customer"), "Abusive messages");
    await user.click(ban);
    expect(setDisabled).toHaveBeenCalledWith({ customerId: CUSTOMER.id, disabled: true, reason: "Abusive messages" });
    expect(await screen.findByText("This customer is banned.")).toBeTruthy();
    expect(screen.getByText("Abusive messages")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Lift ban" }));
    expect(setDisabled).toHaveBeenLastCalledWith({ customerId: CUSTOMER.id, disabled: false });
    expect(await screen.findByText(/Ban lifted/)).toBeTruthy();
  });
});
