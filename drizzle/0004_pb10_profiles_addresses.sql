CREATE TABLE "delivery_addresses" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "delivery_addresses_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"owner_id" uuid NOT NULL,
	"label" text NOT NULL,
	"recipient" text NOT NULL,
	"phone" text NOT NULL,
	"line1" text NOT NULL,
	"line2" text,
	"barangay" text,
	"city" text NOT NULL,
	"province" text NOT NULL,
	"postal_code" text NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "address_postal_code" CHECK ("delivery_addresses"."postal_code" ~ '^[0-9]{4}$'),
	CONSTRAINT "address_phone" CHECK ("delivery_addresses"."phone" ~ '^[+]?[0-9]{7,15}$'),
	CONSTRAINT "address_text_lengths" CHECK (
    char_length(btrim("delivery_addresses"."label")) between 1 and 60 and
    char_length(btrim("delivery_addresses"."recipient")) between 1 and 100 and
    char_length(btrim("delivery_addresses"."line1")) between 1 and 200 and
    ( "delivery_addresses"."line2" is null or char_length(btrim("delivery_addresses"."line2")) between 1 and 200 ) and
    ( "delivery_addresses"."barangay" is null or char_length(btrim("delivery_addresses"."barangay")) between 1 and 100 ) and
    char_length(btrim("delivery_addresses"."city")) between 1 and 100 and
    char_length(btrim("delivery_addresses"."province")) between 1 and 100
  )
);
--> statement-breakpoint
CREATE TABLE "user_profiles" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"display_name" text,
	"phone" text,
	"role" text DEFAULT 'customer' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "profile_role" CHECK ("user_profiles"."role" in ('customer', 'shopper', 'admin')),
	CONSTRAINT "profile_status" CHECK ("user_profiles"."status" in ('active', 'suspended', 'closed')),
	CONSTRAINT "profile_display_name" CHECK (char_length(btrim("user_profiles"."display_name")) between 1 and 100),
	CONSTRAINT "profile_phone" CHECK ("user_profiles"."phone" ~ '^[+]?[0-9]{7,15}$')
);
--> statement-breakpoint
ALTER TABLE "delivery_addresses" ADD CONSTRAINT "delivery_addresses_owner_id_user_profiles_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user_profiles"("user_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "delivery_addresses_owner_idx" ON "delivery_addresses" USING btree ("owner_id");--> statement-breakpoint
CREATE UNIQUE INDEX "delivery_addresses_one_default_idx" ON "delivery_addresses" USING btree ("owner_id") WHERE "delivery_addresses"."is_default";--> statement-breakpoint
CREATE FUNCTION "public"."provision_customer_profile"() RETURNS trigger
LANGUAGE plpgsql SET search_path TO pg_catalog
AS $$
BEGIN
  INSERT INTO public.user_profiles (user_id, role, status)
  VALUES (NEW.id, 'customer', 'active')
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "provision_customer_profile"
AFTER INSERT ON "public"."users" FOR EACH ROW
EXECUTE FUNCTION "public"."provision_customer_profile"();
