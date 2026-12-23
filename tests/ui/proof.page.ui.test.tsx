import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ProofReview, type DecideProof } from "@/features/proofs";
import type { ActionResult } from "@/shared/action-result";
import type { CustomerProofDto, ProofDecisionResultDto } from "@/shared/schemas/proofs";

// Prompt 10: the customer's proof page (/proof/[token] and /account/orders/[number]/proof).

function proof(overrides: Partial<CustomerProofDto> = {}): CustomerProofDto {
  return {
    orderNumber: "SL2051", version: 2, sentAt: "2026-12-10T04:30:00.000Z", previewUrl: "https://files.example/preview.webp",
    message: "Here is your frame with the new date.", decision: "pending", decidedAt: null, canDecide: true, isLatest: true,
    revisionsUsed: 1, freeRevisions: 2, items: [{ productName: "Classic Frame", sizeLabel: "A4", colourName: "Black", frameTypeName: null, qty: 1 }], ...overrides,
  };
}

const result = (decision: ProofDecisionResultDto["decision"]): Promise<ActionResult<ProofDecisionResultDto>> => Promise.resolve({
  ok: true, data: { orderNumber: "SL2051", decision, stage: decision === "approved" ? "production" : "designing", extraRevision: false },
});

function setup(dto: CustomerProofDto = proof(), decide: DecideProof = vi.fn<DecideProof>((input) => result(input.decision))) {
  render(<ProofReview proof={dto} decide={decide} orderHref="/account/orders/SL2051" />);
  return { decide, user: userEvent.setup() };
}

describe("proof page", () => {
  it("shows the watermarked preview, the designer's message, the items and the revisions", () => {
    setup();
    expect(screen.getByRole("heading", { level: 1, name: "Your design proof" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "Design proof, version 2" })).toBeTruthy();
    expect(screen.getByText("Here is your frame with the new date.")).toBeTruthy();
    expect(screen.getByText(/1 × Classic Frame \(A4, Black\)/)).toBeTruthy();
    expect(screen.getByText(/Revisions used: 1 of 2 free\./).textContent).not.toContain("fee");
    expect(screen.getByRole("link", { name: "Back to your order" }).getAttribute("href")).toBe("/account/orders/SL2051");
  });

  it("zooms the preview", async () => {
    const { user } = setup();
    const zoom = screen.getByRole("button", { name: "Zoom in" });
    await user.click(zoom);
    expect(screen.getByRole("button", { name: "Zoom out" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("asks for confirmation before approving, then approves", async () => {
    const { user, decide } = setup();
    await user.click(screen.getByRole("button", { name: "Approve" }));
    const dialog = screen.getByRole("dialog", { name: "Approve this design?" });
    expect(dialog.textContent).toContain("Printing starts after approval");
    expect(decide).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Approve and print" }));
    expect(decide).toHaveBeenCalledWith({ decision: "approved" });
    expect(await screen.findByText(/We're printing your order now/)).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect((screen.getByRole("button", { name: "Approve" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("keeps focus inside the approve dialog and closes it with Escape", async () => {
    const { user, decide } = setup();
    await user.click(screen.getByRole("button", { name: "Approve" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toBe(document.activeElement);
    await user.tab();
    expect(screen.getByRole("button", { name: "Go back" })).toBe(document.activeElement);
    await user.tab();
    expect(screen.getByRole("button", { name: "Approve and print" })).toBe(document.activeElement);
    await user.tab();
    expect(screen.getByRole("button", { name: "Go back" })).toBe(document.activeElement);
    await user.tab({ shift: true });
    expect(screen.getByRole("button", { name: "Approve and print" })).toBe(document.activeElement);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(decide).not.toHaveBeenCalled();
  });

  it("needs a note of at least 10 characters to request changes", async () => {
    const { user, decide } = setup();
    await user.click(screen.getByRole("button", { name: "Request changes" }));
    const note = screen.getByLabelText("What would you like us to change?");
    const send = screen.getByRole("button", { name: "Send my changes" });
    await user.type(note, "Too short");
    expect((send as HTMLButtonElement).disabled).toBe(true);
    await user.type(note, " — please make the names larger");
    expect((send as HTMLButtonElement).disabled).toBe(false);
    await user.click(send);
    expect(decide).toHaveBeenCalledWith({ decision: "changes_requested", note: "Too short — please make the names larger" });
    expect(await screen.findByText(/we've got your changes/)).toBeTruthy();
  });

  it("shows the server's note error next to the field", async () => {
    const decide = vi.fn<DecideProof>(() => Promise.resolve({ ok: false, error: { code: "VALIDATION", message: "Check the form.", fieldErrors: { note: ["Tell us what to change."] } } }));
    const { user } = setup(proof(), decide);
    await user.click(screen.getByRole("button", { name: "Request changes" }));
    const note = screen.getByLabelText("What would you like us to change?");
    await user.type(note, "Something different please");
    await user.click(screen.getByRole("button", { name: "Send my changes" }));
    await waitFor(() => expect(screen.getByLabelText("What would you like us to change?").getAttribute("aria-invalid")).toBe("true"));
    expect(screen.getByText("Tell us what to change.")).toBeTruthy();
  });

  it("warns about fees once the free revisions are used", async () => {
    const { user } = setup(proof({ revisionsUsed: 2 }));
    expect(screen.getByText(/Revisions used: 2 of 2 free\./).textContent).toContain("Additional revisions may incur a fee.");
    await user.click(screen.getByRole("button", { name: "Request changes" }));
    expect(screen.getByText(/At least 10 characters/).textContent).toContain("Additional revisions may incur a fee.");
  });

  it.each([
    [{ isLatest: false, canDecide: false }, "replaced by a newer version"],
    [{ decision: "approved" as const, decidedAt: "2026-12-11T04:30:00.000Z", canDecide: false }, "You approved this proof"],
    [{ decision: "changes_requested" as const, decidedAt: "2026-12-11T04:30:00.000Z", canDecide: false }, "You asked for changes"],
    [{ canDecide: false }, "isn't waiting for your answer"],
  ])("is read-only when %o", (overrides, text) => {
    setup(proof(overrides));
    expect(screen.getByRole("status").textContent).toContain(text);
    expect((screen.getByRole("button", { name: "Approve" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Request changes" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("explains a PDF proof has no preview", () => {
    setup(proof({ previewUrl: null }));
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByText(/This proof is a PDF/)).toBeTruthy();
  });
});
