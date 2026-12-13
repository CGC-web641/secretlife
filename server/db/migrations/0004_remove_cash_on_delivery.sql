ALTER TABLE "orders" DROP CONSTRAINT "orders_cod_confirmation_is_cod";--> statement-breakpoint
ALTER TABLE "orders" DROP CONSTRAINT "orders_cod_confirmed_by_admin_users_id_fk";
--> statement-breakpoint
ALTER TABLE "orders" ALTER COLUMN "payment_method" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."payment_method";--> statement-breakpoint
CREATE TYPE "public"."payment_method" AS ENUM('card', 'bank');--> statement-breakpoint
ALTER TABLE "orders" ALTER COLUMN "payment_method" SET DATA TYPE "public"."payment_method" USING "payment_method"::"public"."payment_method";--> statement-breakpoint
ALTER TABLE "orders" DROP COLUMN "cod_confirmed_at";--> statement-breakpoint
ALTER TABLE "orders" DROP COLUMN "cod_confirmed_by";