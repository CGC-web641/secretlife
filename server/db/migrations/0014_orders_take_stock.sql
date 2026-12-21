ALTER TYPE "public"."order_stage" ADD VALUE 'ready_to_ship' BEFORE 'shipped';--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "stock_taken" integer;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_stock_taken_range" CHECK ("order_items"."stock_taken" is null or "order_items"."stock_taken" between 0 and "order_items"."qty");