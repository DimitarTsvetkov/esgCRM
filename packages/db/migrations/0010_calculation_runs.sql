CREATE TYPE "public"."emission_method" AS ENUM('supplier', 'activity', 'hybrid', 'spend');--> statement-breakpoint
CREATE TYPE "public"."emission_source_type" AS ENUM('transaction', 'activity');--> statement-breakpoint
CREATE TABLE "calculation_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"period_from" date NOT NULL,
	"period_to" date NOT NULL,
	"engine_version" text NOT NULL,
	"factor_sets" jsonb NOT NULL,
	"scope1_kg" numeric(20, 6) NOT NULL,
	"scope2_location_kg" numeric(20, 6) NOT NULL,
	"scope2_market_kg" numeric(20, 6) NOT NULL,
	"scope3_kg" numeric(20, 6) NOT NULL,
	"total_kg" numeric(20, 6) NOT NULL,
	"line_count" integer NOT NULL,
	"unfactored_count" integer NOT NULL,
	"triggered_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "calculation_runs_period" CHECK ("calculation_runs"."period_from" <= "calculation_runs"."period_to")
);
--> statement-breakpoint
ALTER TABLE "calculation_runs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "emission_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"run_id" uuid NOT NULL,
	"source_type" "emission_source_type" NOT NULL,
	"source_id" uuid NOT NULL,
	"category_code" text,
	"scope" smallint,
	"s3_category" smallint,
	"scope2_method" text,
	"method" "emission_method",
	"quality_tier" smallint,
	"quantity" numeric(20, 6),
	"unit" text,
	"spend_eur" numeric(20, 6),
	"spend_eur_factor_basis" numeric(20, 6),
	"factor_id" text,
	"factor_set_id" text,
	"factor_set_version" integer,
	"match_step" text,
	"kg_co2e" numeric(20, 6),
	"unfactored_reason" text,
	"booked_month" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "emission_lines_scope" CHECK ("emission_lines"."scope" IS NULL OR "emission_lines"."scope" BETWEEN 1 AND 3),
	CONSTRAINT "emission_lines_tier" CHECK ("emission_lines"."quality_tier" IS NULL OR "emission_lines"."quality_tier" BETWEEN 1 AND 4),
	CONSTRAINT "emission_lines_factored" CHECK (("emission_lines"."kg_co2e" IS NOT NULL) <> ("emission_lines"."unfactored_reason" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "emission_lines" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "calculation_runs" ADD CONSTRAINT "calculation_runs_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calculation_runs" ADD CONSTRAINT "calculation_runs_triggered_by_users_id_fk" FOREIGN KEY ("triggered_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "emission_lines" ADD CONSTRAINT "emission_lines_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "emission_lines" ADD CONSTRAINT "emission_lines_run_id_calculation_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."calculation_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "emission_lines" ADD CONSTRAINT "emission_lines_category_code_esg_categories_code_fk" FOREIGN KEY ("category_code") REFERENCES "public"."esg_categories"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "calculation_runs_org_created_idx" ON "calculation_runs" USING btree ("organization_id","created_at");--> statement-breakpoint
CREATE INDEX "emission_lines_run_idx" ON "emission_lines" USING btree ("run_id");--> statement-breakpoint
CREATE INDEX "emission_lines_org_idx" ON "emission_lines" USING btree ("organization_id");