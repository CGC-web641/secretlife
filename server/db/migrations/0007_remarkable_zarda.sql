ALTER TYPE "public"."job_status" ADD VALUE 'skipped';--> statement-breakpoint
ALTER TABLE "proofs" ADD COLUMN "reminders_sent" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "proofs" ADD COLUMN "last_reminded_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "job_runs_one_running_uq" ON "job_runs" USING btree ("job") WHERE "job_runs"."status" = 'running';--> statement-breakpoint
ALTER TABLE "proofs" ADD CONSTRAINT "proofs_reminders_sent_range" CHECK ("proofs"."reminders_sent" between 0 and 2);--> statement-breakpoint
ALTER TABLE "proofs" ADD CONSTRAINT "proofs_reminded_at_set" CHECK (("proofs"."reminders_sent" = 0) = ("proofs"."last_reminded_at" is null));