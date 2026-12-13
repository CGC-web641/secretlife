ALTER TABLE "proofs" ADD COLUMN "preview_upload_id" uuid;--> statement-breakpoint
ALTER TABLE "proofs" ADD COLUMN "evidence_note" text;--> statement-breakpoint
ALTER TABLE "proofs" ADD CONSTRAINT "proofs_preview_upload_id_uploads_id_fk" FOREIGN KEY ("preview_upload_id") REFERENCES "public"."uploads"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "proofs_order_idx" ON "proofs" USING btree ("order_id");--> statement-breakpoint
ALTER TABLE "proofs" ADD CONSTRAINT "proofs_evidence_note_length" CHECK ("proofs"."evidence_note" is null or char_length("proofs"."evidence_note") <= 1000);--> statement-breakpoint
ALTER TABLE "proofs" ADD CONSTRAINT "proofs_evidence_is_staff" CHECK ("proofs"."evidence_note" is null or "proofs"."decided_by_type" = 'staff');