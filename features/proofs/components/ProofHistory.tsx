"use client";
import Image from "next/image";
import { useEffect, useState } from "react";
import { formatDateTime } from "@/lib/format";
import type { StaffProofDto } from "@/shared/schemas/proofs";
import type { StaffProofActions } from "./SendProof";

const DECISION_TEXT: Record<StaffProofDto["decision"], string> = { pending: "Waiting for the customer", approved: "Approved", changes_requested: "Changes requested" };

/** Every proof version of an order, newest first, for the staff order panel. */
export function ProofHistory({ orderId, actions }: { orderId: string; actions: StaffProofActions }) {
  const [proofs, setProofs] = useState<readonly StaffProofDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void actions.list({ orderId }).then((result) => {
      if (!live) return;
      if (result.ok) setProofs(result.data);
      else setError(result.error.message);
    });
    return () => { live = false; };
  }, [actions, orderId]);

  if (error) return <p role="alert" className="text-sm text-blush-deep">{error}</p>;
  if (!proofs?.length) return null;
  return (
    <section aria-label="Proof versions" className="rounded-lg border p-4">
      <h3 className="text-xs font-medium uppercase tracking-wider text-neutral-600">Proofs</h3>
      <ol className="mt-3 space-y-3">
        {proofs.toReversed().map((proof) => (
          <li key={proof.id} className="flex gap-3 text-sm">
            <div className="relative h-20 w-16 shrink-0 overflow-hidden rounded bg-cream">
              {proof.previewUrl ? <Image src={proof.previewUrl} alt={`Proof version ${proof.version}`} fill sizes="64px" unoptimized className="object-cover" /> : <span className="grid h-full place-items-center text-[10px] text-neutral-600">PDF</span>}
            </div>
            <div>
              <p className="font-medium">v{proof.version} · {proof.replaced ? "Replaced" : DECISION_TEXT[proof.decision]}{proof.decidedBy === "staff" ? " (recorded by staff)" : ""}</p>
              <p className="text-xs text-neutral-600">Sent {formatDateTime(proof.sentAt)} by {proof.sentVia === "whatsapp" ? "WhatsApp" : "email"}{proof.decidedAt ? ` · decided ${formatDateTime(proof.decidedAt)}` : ""}</p>
              {proof.note && <p className="mt-1 whitespace-pre-line text-neutral-700">“{proof.note}”</p>}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
