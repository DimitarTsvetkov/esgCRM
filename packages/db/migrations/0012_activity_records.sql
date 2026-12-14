CREATE TYPE "public"."activity_source" AS ENUM('manual', 'bill', 'supplier', 'derived');--> statement-breakpoint
CREATE TABLE "activity_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"activity_type" text NOT NULL,
	"category_code" text NOT NULL,
	"quantity" numeric(20, 6) NOT NULL,
	"unit" text NOT NULL,
	"period_from" date NOT NULL,
	"period_to" date NOT NULL,
	"site_id" uuid,
	"vehicle_id" uuid,
	"transaction_id" uuid,
	"source" "activity_source" DEFAULT 'manual' NOT NULL,
	"note" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "activity_records_quantity_positive" CHECK ("activity_records"."quantity" > 0),
	CONSTRAINT "activity_records_period" CHECK ("activity_records"."period_from" <= "activity_records"."period_to"),
	CONSTRAINT "activity_records_type_format" CHECK ("activity_records"."activity_type" ~ '^[a-z0-9_]+\.[a-z0-9_.]+$'),
	CONSTRAINT "activity_records_note_length" CHECK ("activity_records"."note" IS NULL OR length("activity_records"."note") <= 500)
);
--> statement-breakpoint
ALTER TABLE "activity_records" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "activity_records" ADD CONSTRAINT "activity_records_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity_records" ADD CONSTRAINT "activity_records_category_code_esg_categories_code_fk" FOREIGN KEY ("category_code") REFERENCES "public"."esg_categories"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity_records" ADD CONSTRAINT "activity_records_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity_records" ADD CONSTRAINT "activity_records_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity_records" ADD CONSTRAINT "activity_records_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity_records" ADD CONSTRAINT "activity_records_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "activity_records_org_period_idx" ON "activity_records" USING btree ("organization_id","period_from");--> statement-breakpoint
CREATE UNIQUE INDEX "activity_records_transaction_key" ON "activity_records" USING btree ("transaction_id") WHERE "activity_records"."transaction_id" IS NOT NULL;