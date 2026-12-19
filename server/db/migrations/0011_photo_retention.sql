-- ADR 0027: brings files and settings stored under the old rules in line with the new ones.
-- Photos and proofs: 15 days after shipping (was 90). The nightly job deletes what is then due.
UPDATE "settings" SET "value" = '15'::jsonb WHERE "key" = 'retention_days_photos' AND jsonb_typeof("value") = 'number' AND ("value")::text::numeric > 15;--> statement-breakpoint
UPDATE "uploads" AS u SET "delete_after" = LEAST(u."delete_after", s."shipped_at" + interval '15 days')
FROM "shipments" AS s
WHERE u."owner_type" = 'order' AND u."owner_ref" = s."order_id"::text AND u."purpose" IN ('photo', 'proof') AND u."status" <> 'deleted';--> statement-breakpoint
-- Bank slips were scheduled together with the photos: a year from upload at the earliest.
UPDATE "uploads" SET "delete_after" = GREATEST("delete_after", "created_at" + interval '1 year')
WHERE "purpose" = 'slip' AND "status" = 'verified' AND "delete_after" IS NOT NULL;--> statement-breakpoint
-- Photos that never became part of an order had no date at all.
UPDATE "uploads" SET "delete_after" = now() + interval '7 days'
WHERE "owner_type" = 'cart' AND "purpose" = 'photo' AND "status" = 'verified' AND "delete_after" IS NULL;
