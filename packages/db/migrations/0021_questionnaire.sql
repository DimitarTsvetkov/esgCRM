CREATE TYPE "public"."answer_status" AS ENUM('draft', 'complete', 'not_applicable', 'omitted');--> statement-breakpoint
ALTER TYPE "public"."work_section" ADD VALUE 'questionnaire';--> statement-breakpoint
CREATE TABLE "evidence_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"reporting_year" smallint NOT NULL,
	"section_code" text NOT NULL,
	"storage_path" text NOT NULL,
	"file_name" text NOT NULL,
	"content_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"sha256" text NOT NULL,
	"uploaded_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "evidence_files_section" CHECK ("evidence_files"."section_code" ~ '^B[0-9]{1,2}$'),
	CONSTRAINT "evidence_files_year" CHECK ("evidence_files"."reporting_year" between 2000 and 2100),
	CONSTRAINT "evidence_files_size" CHECK ("evidence_files"."size_bytes" > 0 and "evidence_files"."size_bytes" <= 10485760),
	CONSTRAINT "evidence_files_sha256" CHECK ("evidence_files"."sha256" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "evidence_files_path" CHECK ("evidence_files"."storage_path" like "evidence_files"."organization_id"::text || '/' || "evidence_files"."reporting_year"::text || '/' || "evidence_files"."section_code" || '/%')
);
--> statement-breakpoint
ALTER TABLE "evidence_files" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "questionnaire_answer_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"answer_id" uuid NOT NULL,
	"catalogue_id" text NOT NULL,
	"reporting_year" smallint NOT NULL,
	"datapoint_code" text NOT NULL,
	"value" jsonb,
	"status" "answer_status" NOT NULL,
	"reason" text,
	"changed_by" uuid,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "questionnaire_answer_history" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "questionnaire_answers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"catalogue_id" text DEFAULT 'vs-2026' NOT NULL,
	"reporting_year" smallint NOT NULL,
	"datapoint_code" text NOT NULL,
	"value" jsonb,
	"status" "answer_status" NOT NULL,
	"reason" text,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "questionnaire_answers_year" CHECK ("questionnaire_answers"."reporting_year" between 2000 and 2100),
	CONSTRAINT "questionnaire_answers_code" CHECK ("questionnaire_answers"."datapoint_code" ~ '^B[0-9]{1,2}\.[a-z0-9_]+$'),
	CONSTRAINT "questionnaire_answers_reason" CHECK (("questionnaire_answers"."status" in ('not_applicable', 'omitted')) = ("questionnaire_answers"."reason" is not null and length(trim("questionnaire_answers"."reason")) > 0) and ("questionnaire_answers"."status" not in ('not_applicable', 'omitted') or "questionnaire_answers"."value" is null))
);
--> statement-breakpoint
ALTER TABLE "questionnaire_answers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "evidence_files" ADD CONSTRAINT "evidence_files_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evidence_files" ADD CONSTRAINT "evidence_files_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "questionnaire_answer_history" ADD CONSTRAINT "questionnaire_answer_history_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "questionnaire_answer_history" ADD CONSTRAINT "questionnaire_answer_history_changed_by_users_id_fk" FOREIGN KEY ("changed_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "questionnaire_answers" ADD CONSTRAINT "questionnaire_answers_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "questionnaire_answers" ADD CONSTRAINT "questionnaire_answers_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "evidence_files_path_key" ON "evidence_files" USING btree ("storage_path");--> statement-breakpoint
CREATE INDEX "evidence_files_org_year_idx" ON "evidence_files" USING btree ("organization_id","reporting_year","section_code");--> statement-breakpoint
CREATE INDEX "questionnaire_answer_history_answer_idx" ON "questionnaire_answer_history" USING btree ("answer_id","changed_at");--> statement-breakpoint
CREATE UNIQUE INDEX "questionnaire_answers_key" ON "questionnaire_answers" USING btree ("organization_id","catalogue_id","reporting_year","datapoint_code");