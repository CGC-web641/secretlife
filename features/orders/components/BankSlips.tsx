"use client";
import Image from "next/image";
import { useState } from "react";
import { FileText } from "lucide-react";
import { formatDateTime } from "@/lib/format";
import type { StaffBankSlipDto } from "@/shared/schemas/orders";
import { downloadFiles, type OrderActionSet } from "../order-actions";
import { Lightbox, type LightboxPhoto } from "./Lightbox";
import { useOrderAction } from "./useOrderAction";

/** The payment slips a bank-transfer customer sent, beside the "Verify transfer" form. A photo opens full screen; a PDF downloads. */
export function BankSlips({ orderNumber, slips, actions, onConflict }: { orderNumber: string; slips: readonly StaffBankSlipDto[]; actions: Pick<OrderActionSet, "mediaUrl">; onConflict: () => void }) {
  const runner = useOrderAction(onConflict);
  const [photo, setPhoto] = useState<LightboxPhoto | null>(null);
  const open = (slip: StaffBankSlipDto) => void runner.run(() => actions.mediaUrl({ uploadId: slip.uploadId, variant: "original" }), ({ url }) => {
    if (slip.thumbUrl) setPhoto({ src: url, name: `${orderNumber}_slip.jpg`, label: "Payment slip" });
    else downloadFiles([{ url, fileName: `${orderNumber}_slip.pdf` }]);
  });
  return (
    <section aria-label="Payment slip" className="space-y-2 rounded-lg border p-3 text-sm">
      <h3 className="text-xs font-medium uppercase tracking-wider text-neutral-600">Payment slip</h3>
      {slips.length === 0 && <p className="text-neutral-600">The customer hasn&apos;t sent a slip yet.</p>}
      <ul className="space-y-2">
        {slips.map((slip) => (
          <li key={slip.uploadId}>
            <button type="button" disabled={runner.busy} onClick={() => open(slip)} className="flex w-full items-center gap-3 rounded-md border p-2 text-left hover:bg-neutral-50 disabled:opacity-60">
              <span className="relative grid h-20 w-16 shrink-0 place-items-center overflow-hidden rounded bg-cream text-neutral-600">
                {slip.thumbUrl ? <Image src={slip.thumbUrl} alt="" fill sizes="64px" unoptimized className="object-cover" /> : <FileText size={22} aria-hidden />}
              </span>
              <span><span className="block font-medium underline">{slip.thumbUrl ? "View slip" : "Download slip"}</span><span className="text-xs text-neutral-600">Sent {formatDateTime(slip.sentAt)}</span></span>
            </button>
          </li>
        ))}
      </ul>
      {runner.error && <p role="alert" className="text-blush-deep">{runner.error}</p>}
      <Lightbox photo={photo} onClose={() => setPhoto(null)} />
    </section>
  );
}
