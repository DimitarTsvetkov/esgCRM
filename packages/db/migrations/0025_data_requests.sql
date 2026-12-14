CREATE TYPE "public"."data_request_status" AS ENUM('sent', 'opened', 'in_progress', 'submitted', 'accepted', 'rejected', 'declined', 'withdrawn', 'expired');--> statement-breakpoint
CREATE TYPE "public"."data_request_template" AS ENUM('carbon_snapshot', 'vsme_basic');--> statement-breakpoint
CREATE TABLE "data_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"requester_org_id" uuid NOT NULL,
	"requester_name" text DEFAULT '' NOT NULL,
	"recipient_account_id" uuid NOT NULL,
	"recipient_org_id" uuid,
	"template" "data_request_template" NOT NULL,
	"reporting_year" smallint NOT NULL,
	"message" text,
	"due_date" date,
	"status" "data_request_status" DEFAULT 'sent' NOT NULL,
	"token" text DEFAULT '' NOT NULL,
	"shared_report_id" uuid,
	"submission" jsonb,
	"response_note" text,
	"reminder_schedule" jsonb DEFAULT '[7, 14, -3]'::jsonb NOT NULL,
	"created_by" uuid,
	"opened_at" timestamp with time zone,
	"submitted_at" timestamp with time zone,
	"decided_at" timestamp with time zone,
	"decided_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "data_requests_year" CHECK ("data_requests"."reporting_year" between 2000 and 2100),
	CONSTRAINT "data_requests_message" CHECK ("data_requests"."message" is null or length("data_requests"."message") <= 2000),
	CONSTRAINT "data_requests_note" CHECK ("data_requests"."response_note" is null or length("data_requests"."response_note") <= 1000)
);
--> statement-breakpoint
ALTER TABLE "data_requests" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "data_requests" ADD CONSTRAINT "data_requests_requester_org_id_organizations_id_fk" FOREIGN KEY ("requester_org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "data_requests" ADD CONSTRAINT "data_requests_recipient_account_id_crm_accounts_id_fk" FOREIGN KEY ("recipient_account_id") REFERENCES "public"."crm_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "data_requests" ADD CONSTRAINT "data_requests_recipient_org_id_organizations_id_fk" FOREIGN KEY ("recipient_org_id") REFERENCES "public"."organizations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "data_requests" ADD CONSTRAINT "data_requests_shared_report_id_reports_id_fk" FOREIGN KEY ("shared_report_id") REFERENCES "public"."reports"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "data_requests" ADD CONSTRAINT "data_requests_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "data_requests" ADD CONSTRAINT "data_requests_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "data_requests_requester_idx" ON "data_requests" USING btree ("requester_org_id","status","created_at");--> statement-breakpoint
CREATE INDEX "data_requests_recipient_idx" ON "data_requests" USING btree ("recipient_org_id","status","created_at");--> statement-breakpoint
CREATE INDEX "data_requests_account_idx" ON "data_requests" USING btree ("recipient_account_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "data_requests_token_key" ON "data_requests" USING btree ("token");