CREATE TYPE "public"."approval_status" AS ENUM('pending', 'approved', 'rejected', 'withdrawn', 'used');--> statement-breakpoint
ALTER TYPE "public"."membership_role" ADD VALUE 'approver' BEFORE 'operator';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'approval_requested';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'approval_decided';--> statement-breakpoint
CREATE TABLE "report_approvals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"kind" "report_kind" NOT NULL,
	"period_from" date NOT NULL,
	"content" jsonb NOT NULL,
	"status" "approval_status" DEFAULT 'pending' NOT NULL,
	"note" text,
	"requested_by" uuid,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"decision_note" text,
	"report_id" uuid,
	CONSTRAINT "report_approvals_note" CHECK ("report_approvals"."note" is null or length("report_approvals"."note") <= 1000),
	CONSTRAINT "report_approvals_decision_note" CHECK ("report_approvals"."decision_note" is null or length("report_approvals"."decision_note") <= 1000)
);
--> statement-breakpoint
ALTER TABLE "report_approvals" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "require_approval" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "report_approvals" ADD CONSTRAINT "report_approvals_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_approvals" ADD CONSTRAINT "report_approvals_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_approvals" ADD CONSTRAINT "report_approvals_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_approvals" ADD CONSTRAINT "report_approvals_report_id_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."reports"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "report_approvals_org_idx" ON "report_approvals" USING btree ("organization_id","kind","period_from","requested_at");