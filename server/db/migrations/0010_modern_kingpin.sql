CREATE TABLE "security_counters" (
	"event" text NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"count" integer NOT NULL,
	CONSTRAINT "security_counters_event_window_start_pk" PRIMARY KEY("event","window_start"),
	CONSTRAINT "security_counters_count_positive" CHECK ("security_counters"."count" > 0)
);
--> statement-breakpoint
CREATE INDEX "security_counters_window_idx" ON "security_counters" USING btree ("window_start");