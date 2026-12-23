import { z } from "zod";

// Design proofs (prompt 10): staff send a proof, the customer approves it or asks for changes.
// Strict schemas shared by the server actions and the forms. Client-safe.

export const PROOF_CHANNELS = ["whatsapp", "email"] as const;
export type ProofChannel = (typeof PROOF_CHANNELS)[number];
export const PROOF_DECISIONS = ["approved", "changes_requested"] as const;
export type ProofDecisionChoice = (typeof PROOF_DECISIONS)[number];

const orderNumber = z.string().trim().regex(/^SL[0-9]{1,10}$/, "That isn't an order number.");

export const SendProofInput = z.strictObject({
  orderId: z.uuid("Choose a valid order."),
  uploadId: z.uuid("Upload the proof file first."),
  channel: z.enum(PROOF_CHANNELS),
  message: z.string().trim().min(10, "Write a message for the customer (at least 10 characters).").max(1000, "Use at most 1000 characters."),
});
export type SendProofInput = z.input<typeof SendProofInput>;

const decisionFields = {
  decision: z.enum(PROOF_DECISIONS),
  note: z.string().trim().max(1000, "Use at most 1000 characters.").optional(),
};

const needsNote = (input: { decision: ProofDecisionChoice; note?: string | undefined }): boolean =>
  input.decision === "approved" || (input.note ?? "").length >= 10;
const NOTE_REQUIRED = { path: ["note"], message: "Tell us what to change (at least 10 characters)." };

/** A decision on the proof a link points to (`/proof/[token]`). */
export const ProofTokenDecisionInput = z.strictObject({ token: z.string().max(100), ...decisionFields }).refine(needsNote, NOTE_REQUIRED);
export type ProofTokenDecisionInput = z.input<typeof ProofTokenDecisionInput>;

/** A decision on the order's current proof, from the account area (`/account/orders/[number]/proof`). */
export const ProofOrderDecisionInput = z.strictObject({ number: orderNumber, ...decisionFields }).refine(needsNote, NOTE_REQUIRED);
export type ProofOrderDecisionInput = z.input<typeof ProofOrderDecisionInput>;

export const ProofListInput = z.strictObject({ orderId: z.uuid("Choose a valid order.") });
export type ProofListInput = z.input<typeof ProofListInput>;

export interface ProofSentDto {
  readonly proofId: string;
  readonly orderId: string;
  readonly number: string;
  readonly version: number;
  readonly stage: "proof_sent";
  /** For the WhatsApp channel: opens the business WhatsApp with the message and link filled in. */
  readonly whatsappUrl: string | null;
}

export interface CustomerProofDto {
  readonly orderNumber: string;
  readonly version: number;
  readonly sentAt: string;
  /** Signed for 10 minutes. Null for a PDF proof (no preview: the link came by email or WhatsApp). */
  readonly previewUrl: string | null;
  readonly message: string | null;
  readonly decision: "pending" | ProofDecisionChoice;
  readonly decidedAt: string | null;
  readonly canDecide: boolean;
  /** False when a newer version was sent: this one is read-only. */
  readonly isLatest: boolean;
  readonly revisionsUsed: number;
  readonly freeRevisions: number;
  readonly items: readonly { readonly productName: string; readonly sizeLabel: string; readonly colourName: string | null; readonly frameTypeName: string | null; readonly qty: number }[];
}

export interface ProofDecisionResultDto {
  readonly orderNumber: string;
  readonly decision: ProofDecisionChoice;
  readonly stage: "production" | "designing";
  /** More revisions than the free allowance: the studio may charge (the owner was told). */
  readonly extraRevision: boolean;
}

export interface StaffProofDto {
  readonly id: string;
  readonly version: number;
  readonly sentAt: string;
  readonly sentVia: ProofChannel;
  readonly message: string | null;
  readonly decision: "pending" | ProofDecisionChoice;
  /** A newer version was sent before this one was decided. */
  readonly replaced: boolean;
  readonly decidedAt: string | null;
  readonly decidedBy: "customer" | "staff" | null;
  /** The customer's change request, or how staff recorded the customer's answer. */
  readonly note: string | null;
  /** The file sent (download it through the audited media action). */
  readonly uploadId: string;
  /** Watermarked preview, signed for 10 minutes; null for PDFs. */
  readonly previewUrl: string | null;
}
