CREATE TYPE "public"."review_status" AS ENUM('visible', 'hidden');--> statement-breakpoint
CREATE TABLE "product_reviews" (
	"id" uuid PRIMARY KEY NOT NULL,
	"product_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"rating" smallint NOT NULL,
	"comment" text,
	"author_name" text NOT NULL,
	"verified_buyer" boolean NOT NULL,
	"status" "review_status" NOT NULL,
	"author_banned" boolean NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "product_reviews_rating_range" CHECK ("product_reviews"."rating" between 1 and 5),
	CONSTRAINT "product_reviews_comment_length" CHECK ("product_reviews"."comment" is null or char_length("product_reviews"."comment") between 1 and 1000),
	CONSTRAINT "product_reviews_author_name_length" CHECK (char_length("product_reviews"."author_name") between 1 and 80)
);
--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "ban_reason" text;--> statement-breakpoint
ALTER TABLE "product_reviews" ADD CONSTRAINT "product_reviews_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_reviews" ADD CONSTRAINT "product_reviews_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "product_reviews_product_customer_uq" ON "product_reviews" USING btree ("product_id","customer_id");--> statement-breakpoint
CREATE INDEX "product_reviews_public_idx" ON "product_reviews" USING btree ("product_id","updated_at") WHERE "product_reviews"."status" = 'visible' and not "product_reviews"."author_banned";--> statement-breakpoint
CREATE INDEX "product_reviews_admin_idx" ON "product_reviews" USING btree ("created_at","id");--> statement-breakpoint
CREATE INDEX "product_reviews_customer_idx" ON "product_reviews" USING btree ("customer_id");--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_ban_reason_length" CHECK ("customers"."ban_reason" is null or char_length("customers"."ban_reason") between 3 and 300);