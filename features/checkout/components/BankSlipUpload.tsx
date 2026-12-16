"use client";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Upload } from "lucide-react";
import { createHttpUploader, STORE_UPLOADS, UploadFailed, type Uploader } from "@/features/uploads";
import type { ActionResult } from "@/shared/action-result";
import type { PaymentStateDto, SubmitBankSlipInput } from "@/shared/schemas/payments";

export type SubmitBankSlip = (input: SubmitBankSlipInput) => Promise<ActionResult<PaymentStateDto>>;

const storeUploader = createHttpUploader(STORE_UPLOADS);
const ACCEPT = "image/jpeg,image/png,image/webp,application/pdf";

type State = { readonly busy: boolean; readonly message: string | null; readonly error: boolean };

/**
 * Bank transfer: the order's owner uploads the payment slip (image or PDF, private bucket), then
 * sends it to staff, who match it to the bank statement. Shown only while the order is unpaid.
 */
export function BankSlipUpload({ orderNumber, orderId, submitSlip, uploader = storeUploader }: { orderNumber: string; orderId: string; submitSlip: SubmitBankSlip; uploader?: Uploader }) {
  const router = useRouter();
  const id = useId();
  const [state, setState] = useState<State>({ busy: false, message: null, error: false });

  const send = async (file: File | undefined) => {
    if (!file) return;
    setState({ busy: true, message: `Uploading ${file.name}…`, error: false });
    try {
      const { uploadId } = await uploader.upload(file, { purpose: "slip", owner: { type: "order", orderId } }, () => {});
      if (!uploadId) throw new UploadFailed("The upload didn't finish. Please try again.");
      const result = await submitSlip({ orderNumber, uploadId });
      if (!result.ok) throw new UploadFailed(result.error.message);
      setState({ busy: false, message: "Thanks, we've got your slip. We'll confirm your payment soon.", error: false });
      router.refresh();
    } catch (error) {
      setState({ busy: false, message: error instanceof UploadFailed ? error.message : "The upload didn't work. Please try again.", error: true });
    }
  };

  return (
    <section aria-labelledby={`${id}-title`} className="border border-neutral-200 p-5">
      <h2 id={`${id}-title`} className="eyebrow">Bank transfer slip</h2>
      <p className="mt-2 text-sm text-neutral-700">Paid by bank transfer? Upload a photo or PDF of your slip so we can confirm your payment.</p>
      <label htmlFor={id} className={`btn-primary mt-4 inline-flex cursor-pointer items-center gap-2 ${state.busy ? "pointer-events-none opacity-50" : ""}`}>
        <Upload size={15} aria-hidden /> {state.busy ? "Uploading…" : "Upload payment slip"}
      </label>
      <input id={id} type="file" accept={ACCEPT} className="sr-only" disabled={state.busy}
        onChange={(e) => { void send(e.target.files?.[0]); e.target.value = ""; }} />
      <p aria-live="polite" role={state.error ? "alert" : undefined} className={`mt-2 text-sm ${state.error ? "text-blush-deep" : "text-neutral-700"}`}>{state.message}</p>
    </section>
  );
}
