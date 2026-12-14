CREATE TYPE "public"."cost_band" AS ENUM('low', 'medium', 'high');--> statement-breakpoint
CREATE TYPE "public"."plan_action_status" AS ENUM('planned', 'in_progress', 'done', 'dropped');--> statement-breakpoint
CREATE TYPE "public"."target_scope" AS ENUM('s12', 's123');--> statement-breakpoint
ALTER TYPE "public"."work_section" ADD VALUE 'action_plan';--> statement-breakpoint
CREATE TABLE "plan_actions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"library_key" text,
	"title" text NOT NULL,
	"description" text,
	"owner_user_id" uuid,
	"due_date" date,
	"status" "plan_action_status" DEFAULT 'planned' NOT NULL,
	"est_reduction_kg" numeric(18, 3),
	"cost_band" "cost_band",
	"scope" smallint,
	"completed_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plan_actions_title" CHECK (length("plan_actions"."title") between 1 and 200),
	CONSTRAINT "plan_actions_description" CHECK ("plan_actions"."description" is null or length("plan_actions"."description") <= 2000),
	CONSTRAINT "plan_actions_estimate" CHECK ("plan_actions"."est_reduction_kg" is null or "plan_actions"."est_reduction_kg" >= 0),
	CONSTRAINT "plan_actions_scope" CHECK ("plan_actions"."scope" is null or "plan_actions"."scope" between 1 and 3),
	CONSTRAINT "plan_actions_library_key" CHECK ("plan_actions"."library_key" is null or "plan_actions"."library_key" ~ '^[a-z_]{2,40}$')
);
--> statement-breakpoint
ALTER TABLE "plan_actions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "reduction_targets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"scope" "target_scope" NOT NULL,
	"base_year" smallint NOT NULL,
	"base_run_id" uuid,
	"base_kg" numeric(18, 3) DEFAULT '0' NOT NULL,
	"target_year" smallint NOT NULL,
	"reduction_pct" numeric(5, 2) NOT NULL,
	"note" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	"archived_by" uuid,
	CONSTRAINT "reduction_targets_years" CHECK ("reduction_targets"."base_year" between 2000 and 2100 and "reduction_targets"."target_year" > "reduction_targets"."base_year" and "reduction_targets"."target_year" <= "reduction_targets"."base_year" + 30),
	CONSTRAINT "reduction_targets_pct" CHECK ("reduction_targets"."reduction_pct" > 0 and "reduction_targets"."reduction_pct" <= 100),
	CONSTRAINT "reduction_targets_note" CHECK ("reduction_targets"."note" is null or length("reduction_targets"."note") <= 1000)
);
--> statement-breakpoint
ALTER TABLE "reduction_targets" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "plan_actions" ADD CONSTRAINT "plan_actions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_actions" ADD CONSTRAINT "plan_actions_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_actions" ADD CONSTRAINT "plan_actions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_actions" ADD CONSTRAINT "plan_actions_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reduction_targets" ADD CONSTRAINT "reduction_targets_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reduction_targets" ADD CONSTRAINT "reduction_targets_base_run_id_calculation_runs_id_fk" FOREIGN KEY ("base_run_id") REFERENCES "public"."calculation_runs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reduction_targets" ADD CONSTRAINT "reduction_targets_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reduction_targets" ADD CONSTRAINT "reduction_targets_archived_by_users_id_fk" FOREIGN KEY ("archived_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "plan_actions_org_idx" ON "plan_actions" USING btree ("organization_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "reduction_targets_active_key" ON "reduction_targets" USING btree ("organization_id","scope") WHERE "reduction_targets"."archived_at" is null;--> statement-breakpoint
CREATE INDEX "reduction_targets_org_idx" ON "reduction_targets" USING btree ("organization_id","created_at");