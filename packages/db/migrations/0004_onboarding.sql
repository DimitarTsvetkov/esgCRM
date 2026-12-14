CREATE TYPE "public"."data_source_choice" AS ENUM('bank_upload', 'open_banking', 'accounting_export', 'manual');--> statement-breakpoint
CREATE TYPE "public"."heating_type" AS ENUM('none', 'natural_gas', 'district_heating', 'electric', 'heat_pump', 'heating_oil', 'lpg', 'wood', 'coal', 'other');--> statement-breakpoint
CREATE TYPE "public"."onboarding_goal" AS ENUM('bank_asked', 'customer_asked', 'tender', 'own_initiative');--> statement-breakpoint
CREATE TYPE "public"."site_type" AS ENUM('office', 'warehouse', 'plant', 'shop', 'other');--> statement-breakpoint
CREATE TYPE "public"."vehicle_fuel" AS ENUM('diesel', 'petrol', 'lpg', 'cng', 'ev', 'hybrid', 'other');--> statement-breakpoint
CREATE TYPE "public"."vehicle_kind" AS ENUM('car', 'van', 'truck', 'other');--> statement-breakpoint
CREATE TABLE "sites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"type" "site_type" DEFAULT 'office' NOT NULL,
	"address" text,
	"city" text,
	"country" text DEFAULT 'BG' NOT NULL,
	"heating" "heating_type",
	"floor_area_m2" numeric(20, 6),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sites_country_format" CHECK ("sites"."country" ~ '^[A-Z]{2}$'),
	CONSTRAINT "sites_name_not_blank" CHECK (length(trim("sites"."name")) > 0)
);
--> statement-breakpoint
ALTER TABLE "sites" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "vehicles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"site_id" uuid,
	"kind" "vehicle_kind" NOT NULL,
	"fuel" "vehicle_fuel" NOT NULL,
	"count" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vehicles_count_positive" CHECK ("vehicles"."count" > 0)
);
--> statement-breakpoint
ALTER TABLE "vehicles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "reporting_year" smallint;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "currency" text DEFAULT 'EUR' NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "headcount" integer;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "headcount_women" integer;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "headcount_men" integer;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "onboarding_goal" "onboarding_goal";--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "data_source_choice" "data_source_choice";--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "onboarding_step" smallint DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "onboarding_skipped" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "onboarding_completed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sites" ADD CONSTRAINT "sites_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sites_org_idx" ON "sites" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "vehicles_org_idx" ON "vehicles" USING btree ("organization_id");--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_reporting_year" CHECK ("organizations"."reporting_year" is null or "organizations"."reporting_year" between 2000 and 2100);--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_currency_format" CHECK ("organizations"."currency" ~ '^[A-Z]{3}$');--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_headcount_valid" CHECK (("organizations"."headcount" is null or "organizations"."headcount" >= 0) and ("organizations"."headcount_women" is null or "organizations"."headcount_women" >= 0) and ("organizations"."headcount_men" is null or "organizations"."headcount_men" >= 0));--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_onboarding_step" CHECK ("organizations"."onboarding_step" between 1 and 5);