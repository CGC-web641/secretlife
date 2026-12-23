CREATE TABLE "frame_type_prices" (
	"frame_type_id" uuid NOT NULL,
	"size_id" uuid NOT NULL,
	"price_cents" integer NOT NULL,
	CONSTRAINT "frame_type_prices_frame_type_id_size_id_pk" PRIMARY KEY("frame_type_id","size_id"),
	CONSTRAINT "frame_type_prices_price_non_negative" CHECK ("frame_type_prices"."price_cents" >= 0)
);
--> statement-breakpoint
CREATE TABLE "frame_types" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "frame_types_name_length" CHECK (char_length("frame_types"."name") between 2 and 40),
	CONSTRAINT "frame_types_description_length" CHECK (char_length("frame_types"."description") <= 160)
);
--> statement-breakpoint
CREATE TABLE "product_frame_types" (
	"product_id" uuid NOT NULL,
	"frame_type_id" uuid NOT NULL,
	CONSTRAINT "product_frame_types_product_id_frame_type_id_pk" PRIMARY KEY("product_id","frame_type_id")
);
--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "frame_type_name" text;--> statement-breakpoint
ALTER TABLE "frame_type_prices" ADD CONSTRAINT "frame_type_prices_frame_type_id_frame_types_id_fk" FOREIGN KEY ("frame_type_id") REFERENCES "public"."frame_types"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "frame_type_prices" ADD CONSTRAINT "frame_type_prices_size_id_frame_sizes_id_fk" FOREIGN KEY ("size_id") REFERENCES "public"."frame_sizes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_frame_types" ADD CONSTRAINT "product_frame_types_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_frame_types" ADD CONSTRAINT "product_frame_types_frame_type_id_frame_types_id_fk" FOREIGN KEY ("frame_type_id") REFERENCES "public"."frame_types"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "frame_type_prices_size_idx" ON "frame_type_prices" USING btree ("size_id");--> statement-breakpoint
CREATE UNIQUE INDEX "frame_types_name_uq" ON "frame_types" USING btree ("name");--> statement-breakpoint
CREATE INDEX "product_frame_types_frame_type_idx" ON "product_frame_types" USING btree ("frame_type_id");--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_frame_type_name_length" CHECK ("order_items"."frame_type_name" is null or char_length("order_items"."frame_type_name") between 2 and 40);