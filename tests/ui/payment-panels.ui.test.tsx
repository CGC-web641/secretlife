import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { BankSlipUpload, type SubmitBankSlip } from "@/features/checkout";
import { PaymentActions, type PaymentActionSet } from "@/features/orders";
import { UploadFailed, type Uploader } from "@/features/uploads";
import { navigation } from "@/tests/setup/navigation-mock";
import { imageFile } from "./helpers";

const ORDER_ID = "0b6f5f1e-6c3d-4a3e-9f7a-2d3c4b5a6f70";

function uploader(result: { uploadId: string | null } | Error): Uploader {
  return { upload: vi.fn(async () => { if (result instanceof Error) throw result; return { ...result, lowResolution: false }; }) };
}

describe("BankSlipUpload", () => {
  it("uploads the slip for the order, sends it to staff and refreshes the page", async () => {
    const up = uploader({ uploadId: "11111111-1111-4111-8111-111111111111" });
    const submitSlip = vi.fn<SubmitBankSlip>(async () => ({ ok: true as const, data: { orderNumber: "SL2052", paymentStatus: "pending", stage: "awaiting_payment" } }));
    render(<BankSlipUpload orderNumber="SL2052" orderId={ORDER_ID} submitSlip={submitSlip} uploader={up} />);
    await userEvent.upload(screen.getByLabelText(/Upload payment slip/), imageFile("slip.jpg"));
    expect(up.upload).toHaveBeenCalledWith(expect.any(File), { purpose: "slip", owner: { type: "order", orderId: ORDER_ID } }, expect.any(Function));
    expect(submitSlip).toHaveBeenCalledWith({ orderNumber: "SL2052", uploadId: "11111111-1111-4111-8111-111111111111" });
    expect(await screen.findByText(/we've got your slip/)).toBeTruthy();
    expect(navigation.router.refresh).toHaveBeenCalled();
  });

  it("shows the upload's or the server's error as an alert", async () => {
    render(<BankSlipUpload orderNumber="SL2052" orderId={ORDER_ID} submitSlip={vi.fn()} uploader={uploader(new UploadFailed("This type of file isn't accepted here."))} />);
    await userEvent.upload(screen.getByLabelText(/Upload payment slip/), imageFile("slip.jpg"));
    expect((await screen.findByRole("alert")).textContent).toBe("This type of file isn't accepted here.");
  });

  it("reports a refused submission", async () => {
    const submitSlip = vi.fn<SubmitBankSlip>(async () => ({ ok: false as const, error: { code: "VALIDATION" as const, message: "Upload your slip first." } }));
    render(<BankSlipUpload orderNumber="SL2052" orderId={ORDER_ID} submitSlip={submitSlip} uploader={uploader({ uploadId: "11111111-1111-4111-8111-111111111111" })} />);
    await userEvent.upload(screen.getByLabelText(/Upload payment slip/), imageFile("slip.jpg"));
    expect((await screen.findByRole("alert")).textContent).toBe("Upload your slip first.");
  });
});

function actions(): PaymentActionSet {
  const state = { ok: true as const, data: { orderNumber: "SL2052", paymentStatus: "paid", stage: "new" } };
  return {
    confirmCod: vi.fn(async () => state),
    markCodCollected: vi.fn(async () => ({ ok: false as const, error: { code: "CONFLICT" as const, message: "Only an unpaid order that has shipped can be marked collected." } })),
    verifyBankPayment: vi.fn(async () => state),
    refund: vi.fn(async () => ({ ok: true as const, data: { ...state.data, paymentStatus: "partially_refunded", refundedCents: 125_050 } })),
    retryRetrieval: vi.fn(async () => ({ ok: true as const, data: { outcome: "match" as const } })),
  };
}

describe("PaymentActions (admin order card)", () => {
  it("confirms a COD order and shows a refused collection's message", async () => {
    const set = actions();
    const user = userEvent.setup();
    render(<PaymentActions orderNumber="SL2052" method="cod" actions={set} />);
    await user.click(screen.getByRole("button", { name: /Confirm COD/ }));
    expect(set.confirmCod).toHaveBeenCalledWith({ orderNumber: "SL2052" });
    expect(await screen.findByText("Order #SL2052: payment paid, stage new.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /Cash collected/ }));
    expect((await screen.findByRole("alert")).textContent).toContain("has shipped");
  });

  it("verifies a bank transfer with its reference", async () => {
    const set = actions();
    const user = userEvent.setup();
    render(<PaymentActions orderNumber="SL2052" method="bank" actions={set} />);
    await user.type(screen.getByLabelText("Bank reference"), "SMP-42");
    await user.click(screen.getByRole("button", { name: /Verify transfer/ }));
    expect(set.verifyBankPayment).toHaveBeenCalledWith({ orderNumber: "SL2052", bankRef: "SMP-42" });
  });

  it("re-checks a card payment and refunds an amount typed in rupees", async () => {
    const set = actions();
    const user = userEvent.setup();
    render(<PaymentActions orderNumber="SL2052" method="card" actions={set} />);
    await user.click(screen.getByRole("button", { name: /Re-check with PayHere/ }));
    expect(await screen.findByText("PayHere agrees with our records.")).toBeTruthy();
    const refund = screen.getByRole("button", { name: /Refund/ }) as HTMLButtonElement;
    await user.type(screen.getByLabelText("Refund amount (Rs)"), "1,250.5");
    expect(refund.disabled).toBe(true);
    await user.type(screen.getByLabelText("Reason"), "Damaged in transit");
    await user.click(refund);
    expect(set.refund).toHaveBeenCalledWith({ orderNumber: "SL2052", amountCents: 125_050, reason: "Damaged in transit" });
    expect(await screen.findByText(/Refunded so far: Rs 1250.50/)).toBeTruthy();
  });

  it("won't submit an amount that isn't money", async () => {
    const set = actions();
    const user = userEvent.setup();
    render(<PaymentActions orderNumber="SL2052" method="card" actions={set} />);
    await user.type(screen.getByLabelText("Refund amount (Rs)"), "12.345");
    await user.type(screen.getByLabelText("Reason"), "Damaged");
    expect((screen.getByRole("button", { name: /Refund/ }) as HTMLButtonElement).disabled).toBe(true);
  });
});
