CREATE TYPE "public"."categorization_source" AS ENUM('rule_org', 'rule_global', 'ai', 'user');--> statement-breakpoint
CREATE TYPE "public"."categorization_status" AS ENUM('pending', 'auto', 'needs_review', 'confirmed');--> statement-breakpoint
CREATE TABLE "categorization_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"counterparty_norm" text NOT NULL,
	"category_code" text NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "categorization_rules" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "categorizations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"transaction_id" uuid NOT NULL,
	"category_code" text NOT NULL,
	"source" "categorization_source" NOT NULL,
	"confidence" numeric(4, 3),
	"reason" text,
	"model" text,
	"prompt_version" text,
	"rule_id" uuid,
	"decided_by" uuid,
	"decided_at" timestamp with time zone DEFAULT now() NOT NULL,
	"is_current" boolean DEFAULT true NOT NULL,
	CONSTRAINT "categorizations_confidence_valid" CHECK ("categorizations"."confidence" IS NULL OR ("categorizations"."confidence" >= 0 AND "categorizations"."confidence" <= 1))
);
--> statement-breakpoint
ALTER TABLE "categorizations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "esg_categories" (
	"code" text PRIMARY KEY NOT NULL,
	"name_bg" text NOT NULL,
	"name_en" text NOT NULL,
	"scope" smallint,
	"s3_category" smallint,
	"excluded" boolean DEFAULT false NOT NULL,
	"sort_order" smallint NOT NULL,
	"taxonomy_version" smallint NOT NULL,
	CONSTRAINT "esg_categories_scope_valid" CHECK ("esg_categories"."scope" IS NULL OR "esg_categories"."scope" IN (1, 2, 3)),
	CONSTRAINT "esg_categories_s3_valid" CHECK ("esg_categories"."s3_category" IS NULL OR ("esg_categories"."scope" = 3 AND "esg_categories"."s3_category" BETWEEN 1 AND 15))
);
--> statement-breakpoint
ALTER TABLE "esg_categories" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "category_code" text;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "categorization_status" "categorization_status" DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "category_source" "categorization_source";--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "category_confidence" numeric(4, 3);--> statement-breakpoint
ALTER TABLE "categorization_rules" ADD CONSTRAINT "categorization_rules_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "categorization_rules" ADD CONSTRAINT "categorization_rules_category_code_esg_categories_code_fk" FOREIGN KEY ("category_code") REFERENCES "public"."esg_categories"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "categorization_rules" ADD CONSTRAINT "categorization_rules_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "categorizations" ADD CONSTRAINT "categorizations_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "categorizations" ADD CONSTRAINT "categorizations_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "categorizations" ADD CONSTRAINT "categorizations_category_code_esg_categories_code_fk" FOREIGN KEY ("category_code") REFERENCES "public"."esg_categories"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "categorizations" ADD CONSTRAINT "categorizations_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "categorization_rules_org_counterparty_key" ON "categorization_rules" USING btree ("organization_id","counterparty_norm");--> statement-breakpoint
CREATE INDEX "categorizations_tx_idx" ON "categorizations" USING btree ("transaction_id");--> statement-breakpoint
CREATE UNIQUE INDEX "categorizations_current_key" ON "categorizations" USING btree ("transaction_id") WHERE "categorizations"."is_current";--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_category_code_esg_categories_code_fk" FOREIGN KEY ("category_code") REFERENCES "public"."esg_categories"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "transactions_org_status_idx" ON "transactions" USING btree ("organization_id","categorization_status");--> statement-breakpoint
CREATE INDEX "transactions_org_counterparty_idx" ON "transactions" USING btree ("organization_id","counterparty_norm");