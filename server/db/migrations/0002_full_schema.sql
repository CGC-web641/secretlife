CREATE TYPE "public"."admin_role" AS ENUM('owner', 'designer');--> statement-breakpoint
CREATE TYPE "public"."admin_status" AS ENUM('invited', 'active', 'disabled');--> statement-breakpoint
CREATE TYPE "public"."admin_token_purpose" AS ENUM('invite', 'reset');--> statement-breakpoint
CREATE TYPE "public"."customer_status" AS ENUM('active', 'disabled', 'deleted');--> statement-breakpoint
CREATE TYPE "public"."lk_district" AS ENUM('Ampara', 'Anuradhapura', 'Badulla', 'Batticaloa', 'Colombo', 'Galle', 'Gampaha', 'Hambantota', 'Jaffna', 'Kalutara', 'Kandy', 'Kegalle', 'Kilinochchi', 'Kurunegala', 'Mannar', 'Matale', 'Matara', 'Monaragala', 'Mullaitivu', 'Nuwara Eliya', 'Polonnaruwa', 'Puttalam', 'Ratnapura', 'Trincomalee', 'Vavuniya');--> statement-breakpoint
CREATE TYPE "public"."otp_purpose" AS ENUM('verify_email', 'reset_password', 'change_email');--> statement-breakpoint
CREATE TYPE "public"."upload_owner_type" AS ENUM('cart', 'order', 'customer', 'admin');--> statement-breakpoint
CREATE TYPE "public"."upload_purpose" AS ENUM('photo', 'slip', 'proof', 'product_image', 'category_image');--> statement-breakpoint
CREATE TYPE "public"."upload_status" AS ENUM('pending', 'verified', 'rejected', 'deleted');--> statement-breakpoint
CREATE TYPE "public"."category_type" AS ENUM('occasion', 'collection');--> statement-breakpoint
CREATE TYPE "public"."product_kind" AS ENUM('personalised', 'wall_art');--> statement-breakpoint
CREATE TYPE "public"."product_status" AS ENUM('active', 'draft', 'archived');--> statement-breakpoint
CREATE TYPE "public"."slug_entity" AS ENUM('product', 'category');--> statement-breakpoint
CREATE TYPE "public"."text_field" AS ENUM('names', 'date', 'message', 'title');--> statement-breakpoint
CREATE TYPE "public"."order_stage" AS ENUM('awaiting_payment', 'new', 'designing', 'proof_sent', 'production', 'shipped', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."payment_method" AS ENUM('card', 'cod', 'bank');--> statement-breakpoint
CREATE TYPE "public"."payment_status" AS ENUM('pending', 'paid', 'failed', 'cancelled', 'expired', 'partially_refunded', 'refunded', 'charged_back');--> statement-breakpoint
CREATE TYPE "public"."proof_channel" AS ENUM('whatsapp', 'email');--> statement-breakpoint
CREATE TYPE "public"."production_step" AS ENUM('printed', 'framed', 'quality_checked', 'packed');--> statement-breakpoint
CREATE TYPE "public"."payment_attempt_status" AS ENUM('pending', 'success', 'failed', 'cancelled', 'charged_back', 'expired');--> statement-breakpoint
CREATE TYPE "public"."payment_event_source" AS ENUM('notify', 'reconcile');--> statement-breakpoint
CREATE TYPE "public"."refund_status" AS ENUM('requested', 'succeeded', 'failed');--> statement-breakpoint
CREATE TYPE "public"."proof_decider" AS ENUM('customer', 'staff');--> statement-breakpoint
CREATE TYPE "public"."proof_decision" AS ENUM('pending', 'approved', 'changes_requested');--> statement-breakpoint
CREATE TYPE "public"."consent_purpose" AS ENUM('marketing_email', 'gallery', 'gallery_children');--> statement-breakpoint
CREATE SEQUENCE "public"."order_number_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 2052 CACHE 1;--> statement-breakpoint
CREATE TABLE "csp_reports" (
	"id" uuid PRIMARY KEY NOT NULL,
	"directive" text NOT NULL,
	"blocked_uri" text NOT NULL,
	"document_uri" text NOT NULL,
	"count" integer DEFAULT 1 NOT NULL,
	"first_seen" timestamp with time zone NOT NULL,
	"last_seen" timestamp with time zone NOT NULL,
	CONSTRAINT "csp_reports_count_positive" CHECK ("csp_reports"."count" > 0),
	CONSTRAINT "csp_reports_document_uri_no_query" CHECK (strpos("csp_reports"."document_uri", '?') = 0),
	CONSTRAINT "csp_reports_seen_order" CHECK ("csp_reports"."last_seen" >= "csp_reports"."first_seen")
);
--> statement-breakpoint
CREATE TABLE "admin_recovery_codes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"code_hash" text NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "admin_sessions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"id_hash" text NOT NULL,
	"user_id" uuid NOT NULL,
	"mfa_verified" boolean DEFAULT false NOT NULL,
	"ip" text,
	"user_agent" text,
	"created_at" timestamp with time zone NOT NULL,
	"last_seen_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "admin_sessions_id_hash_format" CHECK ("admin_sessions"."id_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "admin_tokens" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"purpose" "admin_token_purpose" NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "admin_tokens_token_hash_format" CHECK ("admin_tokens"."token_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "admin_users" (
	"id" uuid PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"role" "admin_role" NOT NULL,
	"status" "admin_status" DEFAULT 'invited' NOT NULL,
	"password_hash" text,
	"totp_secret_enc" text,
	"totp_enabled" boolean DEFAULT false NOT NULL,
	"totp_last_step" integer,
	"failed_attempts" integer DEFAULT 0 NOT NULL,
	"locked_until" timestamp with time zone,
	"last_login_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "admin_users_email_lower" CHECK ("admin_users"."email" = lower("admin_users"."email")),
	CONSTRAINT "admin_users_name_length" CHECK (char_length("admin_users"."name") between 2 and 80),
	CONSTRAINT "admin_users_failed_attempts_non_negative" CHECK ("admin_users"."failed_attempts" >= 0),
	CONSTRAINT "admin_users_active_has_password" CHECK ("admin_users"."status" <> 'active' or "admin_users"."password_hash" is not null),
	CONSTRAINT "admin_users_totp_enabled_has_secret" CHECK (not "admin_users"."totp_enabled" or "admin_users"."totp_secret_enc" is not null)
);
--> statement-breakpoint
CREATE TABLE "customer_addresses" (
	"id" uuid PRIMARY KEY NOT NULL,
	"customer_id" uuid NOT NULL,
	"label" text NOT NULL,
	"recipient_name" text NOT NULL,
	"line1" text NOT NULL,
	"line2" text,
	"city" text NOT NULL,
	"district" "lk_district" NOT NULL,
	"postal_code" text,
	"is_default" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "customer_addresses_label_length" CHECK (char_length("customer_addresses"."label") between 1 and 30),
	CONSTRAINT "customer_addresses_recipient_length" CHECK (char_length("customer_addresses"."recipient_name") between 2 and 80),
	CONSTRAINT "customer_addresses_line1_length" CHECK (char_length("customer_addresses"."line1") between 3 and 120),
	CONSTRAINT "customer_addresses_line2_length" CHECK ("customer_addresses"."line2" is null or char_length("customer_addresses"."line2") <= 120),
	CONSTRAINT "customer_addresses_city_length" CHECK (char_length("customer_addresses"."city") between 2 and 60),
	CONSTRAINT "customer_addresses_postal_code" CHECK ("customer_addresses"."postal_code" ~ '^[0-9]{5}$')
);
--> statement-breakpoint
CREATE TABLE "customer_sessions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"id_hash" text NOT NULL,
	"customer_id" uuid NOT NULL,
	"ip" text,
	"user_agent" text,
	"created_at" timestamp with time zone NOT NULL,
	"last_seen_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "customer_sessions_id_hash_format" CHECK ("customer_sessions"."id_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "customers" (
	"id" uuid PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"email_verified_at" timestamp with time zone,
	"full_name" text NOT NULL,
	"password_hash" text NOT NULL,
	"status" "customer_status" DEFAULT 'active' NOT NULL,
	"marketing_consent_at" timestamp with time zone,
	"marketing_consent_version" text,
	"terms_version" text NOT NULL,
	"terms_accepted_at" timestamp with time zone NOT NULL,
	"privacy_version" text NOT NULL,
	"failed_logins" integer DEFAULT 0 NOT NULL,
	"locked_until" timestamp with time zone,
	"last_login_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "customers_email_lower" CHECK ("customers"."email" = lower("customers"."email")),
	CONSTRAINT "customers_full_name_length" CHECK (char_length("customers"."full_name") between 2 and 80),
	CONSTRAINT "customers_failed_logins_non_negative" CHECK ("customers"."failed_logins" >= 0),
	CONSTRAINT "customers_marketing_consent_pair" CHECK (("customers"."marketing_consent_at" is null) = ("customers"."marketing_consent_version" is null)),
	CONSTRAINT "customers_deleted_has_time" CHECK (("customers"."status" = 'deleted') = ("customers"."deleted_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "email_otps" (
	"id" uuid PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"customer_id" uuid,
	"purpose" "otp_purpose" NOT NULL,
	"code_hash" text NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"max_attempts" integer DEFAULT 5 NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	"ip" text,
	CONSTRAINT "email_otps_email_lower" CHECK ("email_otps"."email" = lower("email_otps"."email")),
	CONSTRAINT "email_otps_code_hash_format" CHECK ("email_otps"."code_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "email_otps_attempts_range" CHECK ("email_otps"."attempts" >= 0 and "email_otps"."attempts" <= "email_otps"."max_attempts"),
	CONSTRAINT "email_otps_max_attempts_positive" CHECK ("email_otps"."max_attempts" > 0)
);
--> statement-breakpoint
CREATE TABLE "uploads" (
	"id" uuid PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"purpose" "upload_purpose" NOT NULL,
	"status" "upload_status" DEFAULT 'pending' NOT NULL,
	"declared_type" text NOT NULL,
	"declared_bytes" integer NOT NULL,
	"mime" text,
	"bytes" integer,
	"width" integer,
	"height" integer,
	"sha256" text,
	"thumb_key" text,
	"original_name" text,
	"owner_type" "upload_owner_type" NOT NULL,
	"owner_ref" text NOT NULL,
	"reject_reason" text,
	"delete_after" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	"verified_at" timestamp with time zone,
	CONSTRAINT "uploads_declared_bytes_positive" CHECK ("uploads"."declared_bytes" > 0),
	CONSTRAINT "uploads_bytes_positive" CHECK ("uploads"."bytes" is null or "uploads"."bytes" > 0),
	CONSTRAINT "uploads_dimensions_positive" CHECK (("uploads"."width" is null or "uploads"."width" > 0) and ("uploads"."height" is null or "uploads"."height" > 0)),
	CONSTRAINT "uploads_sha256_format" CHECK ("uploads"."sha256" is null or "uploads"."sha256" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "uploads_original_name_length" CHECK ("uploads"."original_name" is null or char_length("uploads"."original_name") <= 255),
	CONSTRAINT "uploads_verified_complete" CHECK ("uploads"."status" <> 'verified' or ("uploads"."mime" is not null and "uploads"."bytes" is not null and "uploads"."sha256" is not null and "uploads"."verified_at" is not null)),
	CONSTRAINT "uploads_rejected_has_reason" CHECK ("uploads"."status" <> 'rejected' or "uploads"."reject_reason" is not null)
);
--> statement-breakpoint
CREATE TABLE "add_ons" (
	"id" uuid PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"description" text NOT NULL,
	"price_cents" integer NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "add_ons_code_format" CHECK ("add_ons"."code" ~ '^[a-z0-9_]+$'),
	CONSTRAINT "add_ons_price_non_negative" CHECK ("add_ons"."price_cents" >= 0)
);
--> statement-breakpoint
CREATE TABLE "categories" (
	"id" uuid PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"type" "category_type" NOT NULL,
	"description" text NOT NULL,
	"intro" text,
	"outro" text,
	"seo_title" text,
	"seo_description" text,
	"image_key" text,
	"visible" boolean DEFAULT true NOT NULL,
	"featured" boolean DEFAULT false NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "categories_slug_format" CHECK ("categories"."slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
	CONSTRAINT "categories_name_length" CHECK (char_length("categories"."name") between 2 and 80)
);
--> statement-breakpoint
CREATE TABLE "frame_colours" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"hex" text NOT NULL,
	"surcharge_cents" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "frame_colours_hex_format" CHECK ("frame_colours"."hex" ~ '^#[0-9a-fA-F]{6}$'),
	CONSTRAINT "frame_colours_surcharge_non_negative" CHECK ("frame_colours"."surcharge_cents" >= 0)
);
--> statement-breakpoint
CREATE TABLE "frame_sizes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"label" text NOT NULL,
	"width_in" numeric(5, 2) NOT NULL,
	"height_in" numeric(5, 2) NOT NULL,
	"base_price_cents" integer NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "frame_sizes_dimensions_positive" CHECK ("frame_sizes"."width_in" > 0 and "frame_sizes"."height_in" > 0),
	CONSTRAINT "frame_sizes_base_price_positive" CHECK ("frame_sizes"."base_price_cents" > 0)
);
--> statement-breakpoint
CREATE TABLE "product_categories" (
	"product_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	CONSTRAINT "product_categories_product_id_category_id_pk" PRIMARY KEY("product_id","category_id")
);
--> statement-breakpoint
CREATE TABLE "product_colours" (
	"product_id" uuid NOT NULL,
	"colour_id" uuid NOT NULL,
	CONSTRAINT "product_colours_product_id_colour_id_pk" PRIMARY KEY("product_id","colour_id")
);
--> statement-breakpoint
CREATE TABLE "product_images" (
	"id" uuid PRIMARY KEY NOT NULL,
	"product_id" uuid NOT NULL,
	"upload_id" uuid NOT NULL,
	"alt" text NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "product_images_alt_length" CHECK (char_length("product_images"."alt") between 1 and 200)
);
--> statement-breakpoint
CREATE TABLE "product_sizes" (
	"product_id" uuid NOT NULL,
	"size_id" uuid NOT NULL,
	"price_cents" integer NOT NULL,
	CONSTRAINT "product_sizes_product_id_size_id_pk" PRIMARY KEY("product_id","size_id"),
	CONSTRAINT "product_sizes_price_positive" CHECK ("product_sizes"."price_cents" > 0)
);
--> statement-breakpoint
CREATE TABLE "products" (
	"id" uuid PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"kind" "product_kind" NOT NULL,
	"description" text NOT NULL,
	"included" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"photo_slots" integer NOT NULL,
	"text_fields" text_field[] DEFAULT '{}' NOT NULL,
	"discount_pct" integer,
	"discount_ends_at" timestamp with time zone,
	"is_new" boolean DEFAULT false NOT NULL,
	"status" "product_status" DEFAULT 'draft' NOT NULL,
	"seo_title" text,
	"seo_description" text,
	"sort" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "products_slug_format" CHECK ("products"."slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
	CONSTRAINT "products_name_length" CHECK (char_length("products"."name") between 2 and 120),
	CONSTRAINT "products_photo_slots_by_kind" CHECK (("products"."kind" = 'wall_art' and "products"."photo_slots" = 0) or ("products"."kind" = 'personalised' and "products"."photo_slots" between 1 and 12)),
	CONSTRAINT "products_discount_range" CHECK ("products"."discount_pct" is null or "products"."discount_pct" between 1 and 90),
	CONSTRAINT "products_discount_end_needs_discount" CHECK ("products"."discount_ends_at" is null or "products"."discount_pct" is not null),
	CONSTRAINT "products_included_is_array" CHECK (jsonb_typeof("products"."included") = 'array')
);
--> statement-breakpoint
CREATE TABLE "slug_redirects" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity" "slug_entity" NOT NULL,
	"old_slug" text NOT NULL,
	"new_slug" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "slug_redirects_old_slug_format" CHECK ("slug_redirects"."old_slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
	CONSTRAINT "slug_redirects_new_slug_format" CHECK ("slug_redirects"."new_slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
	CONSTRAINT "slug_redirects_changes_slug" CHECK ("slug_redirects"."old_slug" <> "slug_redirects"."new_slug")
);
--> statement-breakpoint
CREATE TABLE "order_add_ons" (
	"id" uuid PRIMARY KEY NOT NULL,
	"order_id" uuid NOT NULL,
	"add_on_id" uuid NOT NULL,
	"name_snapshot" text NOT NULL,
	"price_cents" integer NOT NULL,
	CONSTRAINT "order_add_ons_price_non_negative" CHECK ("order_add_ons"."price_cents" >= 0)
);
--> statement-breakpoint
CREATE TABLE "order_events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"order_id" uuid NOT NULL,
	"type" text NOT NULL,
	"actor_type" "actor_type" NOT NULL,
	"actor_id" text,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "order_events_type_format" CHECK ("order_events"."type" ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*$')
);
--> statement-breakpoint
CREATE TABLE "order_item_photos" (
	"id" uuid PRIMARY KEY NOT NULL,
	"order_item_id" uuid NOT NULL,
	"slot" integer NOT NULL,
	"upload_id" uuid NOT NULL,
	CONSTRAINT "order_item_photos_slot_range" CHECK ("order_item_photos"."slot" between 1 and 12)
);
--> statement-breakpoint
CREATE TABLE "order_items" (
	"id" uuid PRIMARY KEY NOT NULL,
	"order_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"product_name" text NOT NULL,
	"product_slug" text NOT NULL,
	"kind" "product_kind" NOT NULL,
	"size_label" text NOT NULL,
	"size_dims" text NOT NULL,
	"colour_name" text,
	"colour_hex" text,
	"unit_price_cents" integer NOT NULL,
	"qty" integer NOT NULL,
	"personalisation" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"instructions" text,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "order_items_unit_price_positive" CHECK ("order_items"."unit_price_cents" > 0),
	CONSTRAINT "order_items_qty_range" CHECK ("order_items"."qty" between 1 and 10),
	CONSTRAINT "order_items_colour_hex_format" CHECK ("order_items"."colour_hex" is null or "order_items"."colour_hex" ~ '^#[0-9a-fA-F]{6}$'),
	CONSTRAINT "order_items_instructions_length" CHECK ("order_items"."instructions" is null or char_length("order_items"."instructions") <= 500),
	CONSTRAINT "order_items_personalisation_is_object" CHECK (jsonb_typeof("order_items"."personalisation") = 'object')
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" uuid PRIMARY KEY NOT NULL,
	"number" text DEFAULT 'SL' || nextval('order_number_seq') NOT NULL,
	"customer_id" uuid NOT NULL,
	"idempotency_key" uuid NOT NULL,
	"payment_method" "payment_method" NOT NULL,
	"payment_status" "payment_status" DEFAULT 'pending' NOT NULL,
	"stage" "order_stage" DEFAULT 'awaiting_payment' NOT NULL,
	"subtotal_cents" integer NOT NULL,
	"addons_cents" integer NOT NULL,
	"shipping_cents" integer NOT NULL,
	"discount_cents" integer DEFAULT 0 NOT NULL,
	"total_cents" integer NOT NULL,
	"currency" text DEFAULT 'LKR' NOT NULL,
	"contact_name" text NOT NULL,
	"contact_email" text NOT NULL,
	"phone" text NOT NULL,
	"address" text NOT NULL,
	"apartment" text,
	"city" text NOT NULL,
	"district" "lk_district" NOT NULL,
	"postal_code" text,
	"occasion" text,
	"needed_by" date,
	"gift_message" text,
	"proof_channel" "proof_channel" NOT NULL,
	"terms_version" text NOT NULL,
	"terms_accepted_at" timestamp with time zone NOT NULL,
	"terms_text" text NOT NULL,
	"cod_confirmed_at" timestamp with time zone,
	"cod_confirmed_by" uuid,
	"expires_at" timestamp with time zone,
	"cancelled_reason" text,
	"needs_review" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "orders_number_format" CHECK ("orders"."number" ~ '^SL[0-9]+$'),
	CONSTRAINT "orders_amounts_non_negative" CHECK ("orders"."subtotal_cents" >= 0 and "orders"."addons_cents" >= 0 and "orders"."shipping_cents" >= 0 and "orders"."discount_cents" >= 0),
	CONSTRAINT "orders_total_adds_up" CHECK ("orders"."total_cents" = "orders"."subtotal_cents" + "orders"."addons_cents" + "orders"."shipping_cents" - "orders"."discount_cents"),
	CONSTRAINT "orders_total_positive" CHECK ("orders"."total_cents" > 0),
	CONSTRAINT "orders_currency_lkr" CHECK ("orders"."currency" = 'LKR'),
	CONSTRAINT "orders_contact_name_length" CHECK (char_length("orders"."contact_name") between 2 and 80),
	CONSTRAINT "orders_contact_email_lower" CHECK ("orders"."contact_email" = lower("orders"."contact_email")),
	CONSTRAINT "orders_phone_e164" CHECK ("orders"."phone" ~ '^\+947[0-9]{8}$'),
	CONSTRAINT "orders_postal_code" CHECK ("orders"."postal_code" ~ '^[0-9]{5}$'),
	CONSTRAINT "orders_gift_message_length" CHECK ("orders"."gift_message" is null or char_length("orders"."gift_message") <= 300),
	CONSTRAINT "orders_cod_confirmation_is_cod" CHECK ("orders"."cod_confirmed_at" is null or "orders"."payment_method" = 'cod'),
	CONSTRAINT "orders_cancelled_has_reason" CHECK ("orders"."stage" <> 'cancelled' or "orders"."cancelled_reason" is not null)
);
--> statement-breakpoint
CREATE TABLE "production_checks" (
	"id" uuid PRIMARY KEY NOT NULL,
	"order_id" uuid NOT NULL,
	"step" "production_step" NOT NULL,
	"done_by" uuid NOT NULL,
	"done_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shipments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"order_id" uuid NOT NULL,
	"courier" text NOT NULL,
	"tracking" text NOT NULL,
	"shipped_at" timestamp with time zone NOT NULL,
	"shipped_by" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bank_verifications" (
	"id" uuid PRIMARY KEY NOT NULL,
	"order_id" uuid NOT NULL,
	"slip_upload_id" uuid NOT NULL,
	"bank_ref" text NOT NULL,
	"verified_by" uuid NOT NULL,
	"verified_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payment_attempts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"order_id" uuid NOT NULL,
	"attempt_no" integer NOT NULL,
	"payhere_order_id" text NOT NULL,
	"amount_cents" integer NOT NULL,
	"amount_str" text NOT NULL,
	"currency" text DEFAULT 'LKR' NOT NULL,
	"status" "payment_attempt_status" DEFAULT 'pending' NOT NULL,
	"payhere_payment_id" text,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "payment_attempts_attempt_no_positive" CHECK ("payment_attempts"."attempt_no" >= 1),
	CONSTRAINT "payment_attempts_payhere_order_id_format" CHECK ("payment_attempts"."payhere_order_id" ~ '^SL[0-9]+-[0-9]+$'),
	CONSTRAINT "payment_attempts_amount_positive" CHECK ("payment_attempts"."amount_cents" > 0),
	CONSTRAINT "payment_attempts_amount_str_format" CHECK ("payment_attempts"."amount_str" ~ '^[0-9]+\.[0-9]{2}$'),
	CONSTRAINT "payment_attempts_currency_lkr" CHECK ("payment_attempts"."currency" = 'LKR')
);
--> statement-breakpoint
CREATE TABLE "payment_events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"received_at" timestamp with time zone NOT NULL,
	"payhere_order_id" text NOT NULL,
	"payhere_payment_id" text,
	"status_code" integer NOT NULL,
	"sig_valid" boolean NOT NULL,
	"amount_match" boolean NOT NULL,
	"processed" boolean DEFAULT false NOT NULL,
	"source" "payment_event_source" NOT NULL,
	"payload_redacted" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "refunds" (
	"id" uuid PRIMARY KEY NOT NULL,
	"order_id" uuid NOT NULL,
	"attempt_id" uuid NOT NULL,
	"amount_cents" integer NOT NULL,
	"reason" text NOT NULL,
	"admin_id" uuid NOT NULL,
	"payhere_ref" text,
	"status" "refund_status" DEFAULT 'requested' NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "refunds_amount_positive" CHECK ("refunds"."amount_cents" > 0)
);
--> statement-breakpoint
CREATE TABLE "proofs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"order_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"upload_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"sent_via" "proof_channel" NOT NULL,
	"sent_at" timestamp with time zone NOT NULL,
	"message" text,
	"decision" "proof_decision" DEFAULT 'pending' NOT NULL,
	"decided_at" timestamp with time zone,
	"decided_ip" text,
	"decided_by_type" "proof_decider",
	"decided_by_id" uuid,
	"customer_note" text,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "proofs_version_positive" CHECK ("proofs"."version" >= 1),
	CONSTRAINT "proofs_token_hash_format" CHECK ("proofs"."token_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "proofs_customer_note_length" CHECK ("proofs"."customer_note" is null or char_length("proofs"."customer_note") <= 1000),
	CONSTRAINT "proofs_decision_complete" CHECK (("proofs"."decision" = 'pending') = ("proofs"."decided_at" is null) and ("proofs"."decided_at" is null) = ("proofs"."decided_by_type" is null) and ("proofs"."decided_by_type" is null) = ("proofs"."decided_by_id" is null))
);
--> statement-breakpoint
CREATE TABLE "consents" (
	"id" uuid PRIMARY KEY NOT NULL,
	"customer_id" uuid NOT NULL,
	"order_id" uuid,
	"purpose" "consent_purpose" NOT NULL,
	"version" text NOT NULL,
	"wording" text NOT NULL,
	"granted_at" timestamp with time zone NOT NULL,
	"withdrawn_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "consents_scope_matches_purpose" CHECK (("consents"."purpose" = 'marketing_email') = ("consents"."order_id" is null)),
	CONSTRAINT "consents_withdrawn_after_granted" CHECK ("consents"."withdrawn_at" is null or "consents"."withdrawn_at" >= "consents"."granted_at")
);
--> statement-breakpoint
ALTER TABLE "audit_log" ADD COLUMN "user_agent" text;--> statement-breakpoint
ALTER TABLE "admin_recovery_codes" ADD CONSTRAINT "admin_recovery_codes_user_id_admin_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."admin_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admin_sessions" ADD CONSTRAINT "admin_sessions_user_id_admin_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."admin_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admin_tokens" ADD CONSTRAINT "admin_tokens_user_id_admin_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."admin_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_addresses" ADD CONSTRAINT "customer_addresses_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_sessions" ADD CONSTRAINT "customer_sessions_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_otps" ADD CONSTRAINT "email_otps_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_categories" ADD CONSTRAINT "product_categories_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_categories" ADD CONSTRAINT "product_categories_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_colours" ADD CONSTRAINT "product_colours_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_colours" ADD CONSTRAINT "product_colours_colour_id_frame_colours_id_fk" FOREIGN KEY ("colour_id") REFERENCES "public"."frame_colours"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_images" ADD CONSTRAINT "product_images_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_images" ADD CONSTRAINT "product_images_upload_id_uploads_id_fk" FOREIGN KEY ("upload_id") REFERENCES "public"."uploads"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_sizes" ADD CONSTRAINT "product_sizes_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_sizes" ADD CONSTRAINT "product_sizes_size_id_frame_sizes_id_fk" FOREIGN KEY ("size_id") REFERENCES "public"."frame_sizes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_add_ons" ADD CONSTRAINT "order_add_ons_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_add_ons" ADD CONSTRAINT "order_add_ons_add_on_id_add_ons_id_fk" FOREIGN KEY ("add_on_id") REFERENCES "public"."add_ons"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_events" ADD CONSTRAINT "order_events_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_item_photos" ADD CONSTRAINT "order_item_photos_order_item_id_order_items_id_fk" FOREIGN KEY ("order_item_id") REFERENCES "public"."order_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_item_photos" ADD CONSTRAINT "order_item_photos_upload_id_uploads_id_fk" FOREIGN KEY ("upload_id") REFERENCES "public"."uploads"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_cod_confirmed_by_admin_users_id_fk" FOREIGN KEY ("cod_confirmed_by") REFERENCES "public"."admin_users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "production_checks" ADD CONSTRAINT "production_checks_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "production_checks" ADD CONSTRAINT "production_checks_done_by_admin_users_id_fk" FOREIGN KEY ("done_by") REFERENCES "public"."admin_users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_shipped_by_admin_users_id_fk" FOREIGN KEY ("shipped_by") REFERENCES "public"."admin_users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_verifications" ADD CONSTRAINT "bank_verifications_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_verifications" ADD CONSTRAINT "bank_verifications_slip_upload_id_uploads_id_fk" FOREIGN KEY ("slip_upload_id") REFERENCES "public"."uploads"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_verifications" ADD CONSTRAINT "bank_verifications_verified_by_admin_users_id_fk" FOREIGN KEY ("verified_by") REFERENCES "public"."admin_users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_attempts" ADD CONSTRAINT "payment_attempts_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_attempt_id_payment_attempts_id_fk" FOREIGN KEY ("attempt_id") REFERENCES "public"."payment_attempts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_admin_id_admin_users_id_fk" FOREIGN KEY ("admin_id") REFERENCES "public"."admin_users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proofs" ADD CONSTRAINT "proofs_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proofs" ADD CONSTRAINT "proofs_upload_id_uploads_id_fk" FOREIGN KEY ("upload_id") REFERENCES "public"."uploads"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consents" ADD CONSTRAINT "consents_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consents" ADD CONSTRAINT "consents_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "csp_reports_dedupe_uq" ON "csp_reports" USING btree ("directive","blocked_uri","document_uri");--> statement-breakpoint
CREATE INDEX "admin_recovery_codes_user_idx" ON "admin_recovery_codes" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "admin_recovery_codes_user_code_uq" ON "admin_recovery_codes" USING btree ("user_id","code_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "admin_sessions_id_hash_uq" ON "admin_sessions" USING btree ("id_hash");--> statement-breakpoint
CREATE INDEX "admin_sessions_user_idx" ON "admin_sessions" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "admin_tokens_token_hash_uq" ON "admin_tokens" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "admin_tokens_user_idx" ON "admin_tokens" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "admin_users_email_uq" ON "admin_users" USING btree ("email");--> statement-breakpoint
CREATE INDEX "customer_addresses_customer_idx" ON "customer_addresses" USING btree ("customer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "customer_addresses_one_default_uq" ON "customer_addresses" USING btree ("customer_id") WHERE "customer_addresses"."is_default";--> statement-breakpoint
CREATE UNIQUE INDEX "customer_sessions_id_hash_uq" ON "customer_sessions" USING btree ("id_hash");--> statement-breakpoint
CREATE INDEX "customer_sessions_customer_idx" ON "customer_sessions" USING btree ("customer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "customers_email_uq" ON "customers" USING btree ("email");--> statement-breakpoint
CREATE INDEX "email_otps_lookup_idx" ON "email_otps" USING btree ("email","purpose","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "uploads_key_uq" ON "uploads" USING btree ("key");--> statement-breakpoint
CREATE INDEX "uploads_owner_idx" ON "uploads" USING btree ("owner_type","owner_ref");--> statement-breakpoint
CREATE INDEX "uploads_retention_idx" ON "uploads" USING btree ("status","delete_after");--> statement-breakpoint
CREATE UNIQUE INDEX "add_ons_code_uq" ON "add_ons" USING btree ("code");--> statement-breakpoint
CREATE UNIQUE INDEX "categories_slug_uq" ON "categories" USING btree ("slug");--> statement-breakpoint
CREATE UNIQUE INDEX "frame_colours_name_uq" ON "frame_colours" USING btree ("name");--> statement-breakpoint
CREATE UNIQUE INDEX "frame_sizes_label_uq" ON "frame_sizes" USING btree ("label");--> statement-breakpoint
CREATE INDEX "product_categories_category_idx" ON "product_categories" USING btree ("category_id");--> statement-breakpoint
CREATE INDEX "product_images_product_idx" ON "product_images" USING btree ("product_id","sort");--> statement-breakpoint
CREATE UNIQUE INDEX "products_slug_uq" ON "products" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "products_status_sort_idx" ON "products" USING btree ("status","sort");--> statement-breakpoint
CREATE UNIQUE INDEX "slug_redirects_entity_old_slug_uq" ON "slug_redirects" USING btree ("entity","old_slug");--> statement-breakpoint
CREATE UNIQUE INDEX "order_add_ons_order_add_on_uq" ON "order_add_ons" USING btree ("order_id","add_on_id");--> statement-breakpoint
CREATE INDEX "order_events_order_created_idx" ON "order_events" USING btree ("order_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "order_item_photos_slot_uq" ON "order_item_photos" USING btree ("order_item_id","slot");--> statement-breakpoint
CREATE INDEX "order_item_photos_upload_idx" ON "order_item_photos" USING btree ("upload_id");--> statement-breakpoint
CREATE INDEX "order_items_order_idx" ON "order_items" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "order_items_product_idx" ON "order_items" USING btree ("product_id");--> statement-breakpoint
CREATE UNIQUE INDEX "orders_number_uq" ON "orders" USING btree ("number");--> statement-breakpoint
CREATE UNIQUE INDEX "orders_idempotency_key_uq" ON "orders" USING btree ("idempotency_key");--> statement-breakpoint
CREATE INDEX "orders_customer_created_idx" ON "orders" USING btree ("customer_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "orders_stage_needed_by_idx" ON "orders" USING btree ("stage","needed_by");--> statement-breakpoint
CREATE INDEX "orders_payment_expiry_idx" ON "orders" USING btree ("payment_status","expires_at");--> statement-breakpoint
CREATE INDEX "orders_phone_idx" ON "orders" USING btree ("phone");--> statement-breakpoint
CREATE UNIQUE INDEX "production_checks_order_step_uq" ON "production_checks" USING btree ("order_id","step");--> statement-breakpoint
CREATE UNIQUE INDEX "shipments_order_uq" ON "shipments" USING btree ("order_id");--> statement-breakpoint
CREATE UNIQUE INDEX "bank_verifications_order_uq" ON "bank_verifications" USING btree ("order_id");--> statement-breakpoint
CREATE UNIQUE INDEX "payment_attempts_payhere_order_id_uq" ON "payment_attempts" USING btree ("payhere_order_id");--> statement-breakpoint
CREATE UNIQUE INDEX "payment_attempts_payhere_payment_id_uq" ON "payment_attempts" USING btree ("payhere_payment_id");--> statement-breakpoint
CREATE UNIQUE INDEX "payment_attempts_order_attempt_uq" ON "payment_attempts" USING btree ("order_id","attempt_no");--> statement-breakpoint
CREATE UNIQUE INDEX "payment_events_payment_status_uq" ON "payment_events" USING btree ("payhere_payment_id","status_code") WHERE "payment_events"."payhere_payment_id" is not null;--> statement-breakpoint
CREATE INDEX "payment_events_payhere_order_idx" ON "payment_events" USING btree ("payhere_order_id");--> statement-breakpoint
CREATE INDEX "refunds_order_idx" ON "refunds" USING btree ("order_id");--> statement-breakpoint
CREATE UNIQUE INDEX "proofs_order_version_uq" ON "proofs" USING btree ("order_id","version");--> statement-breakpoint
CREATE UNIQUE INDEX "proofs_token_hash_uq" ON "proofs" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "proofs_decision_sent_idx" ON "proofs" USING btree ("decision","sent_at");--> statement-breakpoint
CREATE INDEX "consents_customer_purpose_idx" ON "consents" USING btree ("customer_id","purpose");--> statement-breakpoint
CREATE UNIQUE INDEX "consents_active_account_uq" ON "consents" USING btree ("customer_id","purpose") WHERE "consents"."withdrawn_at" is null and "consents"."order_id" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "consents_active_order_uq" ON "consents" USING btree ("order_id","purpose") WHERE "consents"."withdrawn_at" is null and "consents"."order_id" is not null;