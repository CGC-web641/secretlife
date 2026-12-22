ALTER TABLE "products" ADD COLUMN "stock_quantity" integer;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "sold_out" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_stock_quantity_non_negative" CHECK ("products"."stock_quantity" is null or "products"."stock_quantity" >= 0);--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_stock_wall_art_only" CHECK ("products"."kind" = 'wall_art' or ("products"."stock_quantity" is null and not "products"."sold_out"));