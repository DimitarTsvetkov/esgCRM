CREATE TYPE "public"."report_kind" AS ENUM('esg_passport', 'vsme_basic', 'vsme_comprehensive', 'data_export');--> statement-breakpoint
CREATE TYPE "public"."report_status" AS ENUM('draft', 'issued', 'superseded', 'revoked');--> statement-breakpoint
CREATE TABLE "report_views" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"report_id" uuid NOT NULL,
	"viewed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ip_hash" text,
	"user_agent_hash" text
);
--> statement-breakpoint
ALTER TABLE "report_views" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"kind" "report_kind" NOT NULL,
	"run_id" uuid,
	"period_from" date NOT NULL,
	"period_to" date NOT NULL,
	"locale" "locale" NOT NULL,
	"version" integer NOT NULL,
	"status" "report_status" NOT NULL,
	"snapshot" jsonb NOT NULL,
	"snapshot_hash" text NOT NULL,
	"pdf_path" text,
	"verify_code" text NOT NULL,
	"issued_at" timestamp with time zone NOT NULL,
	"valid_until" date NOT NULL,
	"issued_by" uuid,
	"superseded_by" uuid,
	"revoked_at" timestamp with time zone,
	"revoked_by" uuid,
	"revoke_reason" text,
	"assured_by_org_id" uuid,
	"assured_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reports_period" CHECK ("reports"."period_from" <= "reports"."period_to"),
	CONSTRAINT "reports_version_positive" CHECK ("reports"."version" >= 1),
	CONSTRAINT "reports_verify_code_format" CHECK ("reports"."verify_code" ~ '^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$'),
	CONSTRAINT "reports_hash_format" CHECK ("reports"."snapshot_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "reports_revoked" CHECK (("reports"."status" = 'revoked') = ("reports"."revoked_at" IS NOT NULL) AND ("reports"."revoke_reason" IS NULL OR length("reports"."revoke_reason") BETWEEN 3 AND 500))
);
--> statement-breakpoint
ALTER TABLE "reports" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "report_views" ADD CONSTRAINT "report_views_report_id_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."reports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_run_id_calculation_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."calculation_runs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_issued_by_users_id_fk" FOREIGN KEY ("issued_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_revoked_by_users_id_fk" FOREIGN KEY ("revoked_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_assured_by_org_id_organizations_id_fk" FOREIGN KEY ("assured_by_org_id") REFERENCES "public"."organizations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "report_views_report_idx" ON "report_views" USING btree ("report_id","viewed_at");--> statement-breakpoint
CREATE UNIQUE INDEX "reports_verify_code_key" ON "reports" USING btree ("verify_code");--> statement-breakpoint
CREATE UNIQUE INDEX "reports_version_key" ON "reports" USING btree ("organization_id","kind","period_from","version");--> statement-breakpoint
CREATE INDEX "reports_org_idx" ON "reports" USING btree ("organization_id","issued_at");