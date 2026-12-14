// Drizzle schema v0: tenancy and identity (docs/plan/04-data-model.md §1).
// Row-level security policies live in SQL migrations (migrations/0001_rls.sql),
// because they depend on Supabase's auth.uid(). Every table here has RLS enabled.
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
// Supabase owns auth.users; drizzle-kit knows not to create it.
import { authUsers } from "drizzle-orm/supabase";

export const organizationType = pgEnum("organization_type", [
  "sme",
  "partner",
  "bank",
  "buyer",
  "assurer",
  "platform",
]);
export const sizeBand = pgEnum("size_band", ["micro", "small", "medium", "large"]);
export const locale = pgEnum("locale", ["bg", "en"]);
export const membershipRole = pgEnum("membership_role", [
  "owner",
  "admin",
  // Step 2.9: operator rights plus approving and issuing reports (docs/plan/10).
  "approver",
  // Step 1.10: the customer's employee who runs the data work in every section.
  "operator",
  "contributor",
  "viewer",
]);
export const membershipStatus = pgEnum("membership_status", ["active", "invited", "suspended"]);
export const accessGrantScope = pgEnum("access_grant_scope", ["full", "reports_only"]);
// Onboarding (step 1.1, docs/plan/02 M2).
export const onboardingGoal = pgEnum("onboarding_goal", [
  "bank_asked",
  "customer_asked",
  "tender",
  "own_initiative",
]);
export const dataSourceChoice = pgEnum("data_source_choice", [
  "bank_upload",
  "open_banking",
  "accounting_export",
  "manual",
]);
export const siteType = pgEnum("site_type", ["office", "warehouse", "plant", "shop", "other"]);
export const heatingType = pgEnum("heating_type", [
  "none",
  "natural_gas",
  "district_heating",
  "electric",
  "heat_pump",
  "heating_oil",
  "lpg",
  "wood",
  "coal",
  "other",
]);
export const vehicleKind = pgEnum("vehicle_kind", ["car", "van", "truck", "other"]);
export const vehicleFuel = pgEnum("vehicle_fuel", [
  "diesel",
  "petrol",
  "lpg",
  "cng",
  "ev",
  "hybrid",
  "other",
]);

// Bank statement imports (step 1.2, docs/plan/04-data-model.md §2).
export const importFormat = pgEnum("import_format", ["csv", "xlsx", "camt053"]);
export const importStatus = pgEnum("import_status", ["completed", "failed"]);
export const transactionDirection = pgEnum("transaction_direction", ["in", "out"]);
// Categorisation (step 1.3, docs/plan/04-data-model.md §3).
export const categorizationSource = pgEnum("categorization_source", [
  "rule_org",
  "rule_global",
  "ai",
  "user",
]);
export const categorizationStatus = pgEnum("categorization_status", [
  "pending",
  "auto",
  "needs_review",
  "confirmed",
]);

export const activitySource = pgEnum("activity_source", ["manual", "bill", "supplier", "derived"]);
export const emissionSourceType = pgEnum("emission_source_type", ["transaction", "activity"]);
export const emissionMethod = pgEnum("emission_method", [
  "supplier",
  "activity",
  "hybrid",
  "spend",
]);

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
};

export const organizations = pgTable(
  "organizations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    type: organizationType("type").notNull().default("sme"),
    legalName: text("legal_name").notNull(),
    eik: text("eik"),
    vatNo: text("vat_no"),
    naceCode: text("nace_code"),
    sizeBand: sizeBand("size_band"),
    country: text("country").notNull().default("BG"),
    defaultLocale: locale("default_locale").notNull().default("bg"),
    employeesFte: numeric("employees_fte", { precision: 20, scale: 6 }),
    revenueEur: numeric("revenue_eur", { precision: 20, scale: 6 }),
    reportingYearStartMonth: smallint("reporting_year_start_month").notNull().default(1),
    logoPath: text("logo_path"),
    brandColor: text("brand_color"),
    // Company profile from the onboarding wizard (all optional: every step can be skipped).
    reportingYear: smallint("reporting_year"),
    currency: text("currency").notNull().default("EUR"),
    headcount: integer("headcount"),
    headcountWomen: integer("headcount_women"),
    headcountMen: integer("headcount_men"),
    onboardingGoal: onboardingGoal("onboarding_goal"),
    dataSourceChoice: dataSourceChoice("data_source_choice"),
    onboardingStep: smallint("onboarding_step").notNull().default(1),
    onboardingSkipped: text("onboarding_skipped")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    onboardingCompletedAt: timestamp("onboarding_completed_at", { withTimezone: true }),
    // Step 2.9: a second person must approve a report's exact content before it is issued.
    requireApproval: boolean("require_approval").notNull().default(false),
    // Step 2.10: a suspended organisation is read-only for its members (platform admins decide).
    suspendedAt: timestamp("suspended_at", { withTimezone: true }),
    suspendedReason: text("suspended_reason"),
    ...timestamps,
  },
  (t) => [
    check(
      "organizations_reporting_year",
      sql`${t.reportingYear} is null or ${t.reportingYear} between 2000 and 2100`,
    ),
    check("organizations_currency_format", sql`${t.currency} ~ '^[A-Z]{3}$'`),
    check(
      "organizations_headcount_valid",
      sql`(${t.headcount} is null or ${t.headcount} >= 0) and (${t.headcountWomen} is null or ${t.headcountWomen} >= 0) and (${t.headcountMen} is null or ${t.headcountMen} >= 0)`,
    ),
    check("organizations_onboarding_step", sql`${t.onboardingStep} between 1 and 5`),
    check("organizations_eik_format", sql`${t.eik} is null or ${t.eik} ~ '^([0-9]{9}|[0-9]{13})$'`),
    check("organizations_country_format", sql`${t.country} ~ '^[A-Z]{2}$'`),
    check("organizations_reporting_month", sql`${t.reportingYearStartMonth} between 1 and 12`),
  ],
).enableRLS();

// Public profile for each Supabase auth user ("users" in the data model doc).
export const profiles = pgTable("profiles", {
  id: uuid("id")
    .primaryKey()
    .references(() => authUsers.id, { onDelete: "cascade" }),
  fullName: text("full_name"),
  locale: locale("locale").notNull().default("bg"),
  avatarPath: text("avatar_path"),
  ...timestamps,
}).enableRLS();

export const memberships = pgTable(
  "memberships",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    role: membershipRole("role").notNull(),
    status: membershipStatus("status").notNull().default("active"),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("memberships_org_user_key").on(t.organizationId, t.userId),
    index("memberships_user_idx").on(t.userId),
  ],
).enableRLS();

// Explicit cross-organisation access, e.g. an SME granting its accounting firm access.
export const accessGrants = pgTable(
  "access_grants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    grantorOrgId: uuid("grantor_org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    granteeOrgId: uuid("grantee_org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    scope: accessGrantScope("scope").notNull(),
    grantedBy: uuid("granted_by").references(() => authUsers.id, { onDelete: "set null" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    check("access_grants_not_self", sql`${t.grantorOrgId} <> ${t.granteeOrgId}`),
    index("access_grants_grantee_idx").on(t.granteeOrgId),
    index("access_grants_grantor_idx").on(t.grantorOrgId),
  ],
).enableRLS();

// Invitation to join an organisation. Only a SHA-256 hash of the token is stored;
// the raw token appears once, in the invite link. Invitations expire after 14 days.
export const invitations = pgTable(
  "invitations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    role: membershipRole("role").notNull(),
    tokenHash: text("token_hash").notNull(),
    invitedBy: uuid("invited_by").references(() => authUsers.id, { onDelete: "set null" }),
    expiresAt: timestamp("expires_at", { withTimezone: true })
      .notNull()
      .default(sql`now() + interval '14 days'`),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    acceptedBy: uuid("accepted_by").references(() => authUsers.id, { onDelete: "set null" }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("invitations_token_hash_key").on(t.tokenHash),
    index("invitations_org_idx").on(t.organizationId),
    check("invitations_email_lowercase", sql`${t.email} = lower(${t.email})`),
    check("invitations_role_not_owner", sql`${t.role} <> 'owner'`),
  ],
).enableRLS();

// Places where the company operates (docs/plan/04-data-model.md §1).
export const sites = pgTable(
  "sites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    type: siteType("type").notNull().default("office"),
    address: text("address"),
    city: text("city"),
    country: text("country").notNull().default("BG"),
    heating: heatingType("heating"),
    floorAreaM2: numeric("floor_area_m2", { precision: 20, scale: 6 }),
    ...timestamps,
  },
  (t) => [
    index("sites_org_idx").on(t.organizationId),
    check("sites_country_format", sql`${t.country} ~ '^[A-Z]{2}$'`),
    check("sites_name_not_blank", sql`length(trim(${t.name})) > 0`),
  ],
).enableRLS();

// Own or leased vehicles, grouped by kind and fuel (no personal data: plates are optional).
export const vehicles = pgTable(
  "vehicles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    siteId: uuid("site_id").references(() => sites.id, { onDelete: "set null" }),
    kind: vehicleKind("kind").notNull(),
    fuel: vehicleFuel("fuel").notNull(),
    count: integer("count").notNull().default(1),
    ...timestamps,
  },
  (t) => [
    index("vehicles_org_idx").on(t.organizationId),
    check("vehicles_count_positive", sql`${t.count} > 0`),
  ],
).enableRLS();

// The ESG category taxonomy (global, versioned). Rows are added by migrations and must match
// packages/factors/src/taxonomy.ts.
export const esgCategories = pgTable(
  "esg_categories",
  {
    code: text("code").primaryKey(),
    nameBg: text("name_bg").notNull(),
    nameEn: text("name_en").notNull(),
    scope: smallint("scope"),
    s3Category: smallint("s3_category"),
    excluded: boolean("excluded").notNull().default(false),
    sortOrder: smallint("sort_order").notNull(),
    taxonomyVersion: smallint("taxonomy_version").notNull(),
  },
  (t) => [
    check("esg_categories_scope_valid", sql`${t.scope} IS NULL OR ${t.scope} IN (1, 2, 3)`),
    check(
      "esg_categories_s3_valid",
      sql`${t.s3Category} IS NULL OR (${t.scope} = 3 AND ${t.s3Category} BETWEEN 1 AND 15)`,
    ),
  ],
).enableRLS();

// How to read one bank's CSV or Excel export. organization_id NULL = a global template for a
// bank; otherwise the company's own mapping, saved from the column mapper.
export const importTemplates = pgTable(
  "import_templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id").references(() => organizations.id, {
      onDelete: "cascade",
    }),
    name: text("name").notNull(),
    bankName: text("bank_name"),
    // Normalised header row this template was made for; used to pick it again automatically.
    headerSignature: text("header_signature").notNull(),
    detection: jsonb("detection").notNull().default({}),
    columnMap: jsonb("column_map").notNull(),
    dateFormat: text("date_format").notNull(),
    decimalSep: text("decimal_sep").notNull().default(","),
    encoding: text("encoding"),
    createdBy: uuid("created_by").references(() => authUsers.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    index("import_templates_org_idx").on(t.organizationId),
    uniqueIndex("import_templates_org_signature_key")
      .on(t.organizationId, t.headerSignature)
      .where(sql`${t.organizationId} IS NOT NULL`),
    check("import_templates_decimal_sep", sql`${t.decimalSep} IN (',', '.')`),
  ],
).enableRLS();

// One uploaded file and what happened to its rows.
export const imports = pgTable(
  "imports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    templateId: uuid("template_id").references(() => importTemplates.id, {
      onDelete: "set null",
    }),
    fileName: text("file_name").notNull(),
    fileHash: text("file_hash").notNull(),
    fileSize: integer("file_size").notNull(),
    format: importFormat("format").notNull(),
    encoding: text("encoding"),
    status: importStatus("status").notNull(),
    rowsTotal: integer("rows_total").notNull().default(0),
    rowsImported: integer("rows_imported").notNull().default(0),
    rowsDuplicate: integer("rows_duplicate").notNull().default(0),
    rowsError: integer("rows_error").notNull().default(0),
    periodFrom: date("period_from"),
    periodTo: date("period_to"),
    // [{ row, reason, raw }] for rows that could not be read.
    errorReport: jsonb("error_report").notNull().default([]),
    createdBy: uuid("created_by").references(() => authUsers.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    index("imports_org_idx").on(t.organizationId, t.createdAt),
    check("imports_file_hash_format", sql`${t.fileHash} ~ '^[0-9a-f]{64}$'`),
    check(
      "imports_counts_valid",
      sql`${t.rowsImported} >= 0 AND ${t.rowsDuplicate} >= 0 AND ${t.rowsError} >= 0 AND ${t.rowsImported} + ${t.rowsDuplicate} + ${t.rowsError} <= ${t.rowsTotal}`,
    ),
  ],
).enableRLS();

// A booked bank transaction. Amounts are positive; direction says money in or out.
export const transactions = pgTable(
  "transactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    importId: uuid("import_id").references(() => imports.id, { onDelete: "cascade" }),
    accountRef: text("account_ref"),
    bookedAt: date("booked_at").notNull(),
    amount: numeric("amount", { precision: 20, scale: 6 }).notNull(),
    currency: text("currency").notNull(),
    // NULL until a rate is known (non-EUR, non-BGN currencies need the ECB rate).
    amountEur: numeric("amount_eur", { precision: 20, scale: 6 }),
    direction: transactionDirection("direction").notNull(),
    description: text("description"),
    counterpartyName: text("counterparty_name"),
    counterpartyNorm: text("counterparty_norm"),
    counterpartyIban: text("counterparty_iban"),
    reference: text("reference"),
    mcc: text("mcc"),
    dedupeHash: text("dedupe_hash").notNull(),
    excluded: boolean("excluded").notNull().default(false),
    exclusionReason: text("exclusion_reason"),
    // The current category (history in categorizations). Set by apply_categorizations().
    categoryCode: text("category_code").references(() => esgCategories.code),
    categorizationStatus: categorizationStatus("categorization_status")
      .notNull()
      .default("pending"),
    categorySource: categorizationSource("category_source"),
    categoryConfidence: numeric("category_confidence", { precision: 4, scale: 3 }),
    ...timestamps,
  },
  (t) => [
    index("transactions_org_status_idx").on(t.organizationId, t.categorizationStatus),
    index("transactions_org_counterparty_idx").on(t.organizationId, t.counterpartyNorm),
    uniqueIndex("transactions_org_dedupe_key").on(t.organizationId, t.dedupeHash),
    index("transactions_org_booked_idx").on(t.organizationId, t.bookedAt),
    index("transactions_import_idx").on(t.importId),
    check("transactions_amount_positive", sql`${t.amount} > 0`),
    check("transactions_currency_format", sql`${t.currency} ~ '^[A-Z]{3}$'`),
    check("transactions_mcc_format", sql`${t.mcc} IS NULL OR ${t.mcc} ~ '^[0-9]{4}$'`),
  ],
).enableRLS();

// Every category decision ever made for a transaction; is_current marks the one in use.
export const categorizations = pgTable(
  "categorizations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    transactionId: uuid("transaction_id")
      .notNull()
      .references(() => transactions.id, { onDelete: "cascade" }),
    categoryCode: text("category_code")
      .notNull()
      .references(() => esgCategories.code),
    source: categorizationSource("source").notNull(),
    confidence: numeric("confidence", { precision: 4, scale: 3 }),
    reason: text("reason"),
    model: text("model"),
    promptVersion: text("prompt_version"),
    ruleId: uuid("rule_id"),
    decidedBy: uuid("decided_by").references(() => authUsers.id, { onDelete: "set null" }),
    decidedAt: timestamp("decided_at", { withTimezone: true }).notNull().defaultNow(),
    isCurrent: boolean("is_current").notNull().default(true),
  },
  (t) => [
    index("categorizations_tx_idx").on(t.transactionId),
    uniqueIndex("categorizations_current_key")
      .on(t.transactionId)
      .where(sql`${t.isCurrent}`),
    check(
      "categorizations_confidence_valid",
      sql`${t.confidence} IS NULL OR (${t.confidence} >= 0 AND ${t.confidence} <= 1)`,
    ),
  ],
).enableRLS();

// A company's own rule, learned from a correction ("apply to all from this counterparty").
// Built-in rules for everyone live in packages/ai/src/rules.ts, versioned with the code.
export const categorizationRules = pgTable(
  "categorization_rules",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    counterpartyNorm: text("counterparty_norm").notNull(),
    categoryCode: text("category_code")
      .notNull()
      .references(() => esgCategories.code),
    createdBy: uuid("created_by").references(() => authUsers.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("categorization_rules_org_counterparty_key").on(
      t.organizationId,
      t.counterpartyNorm,
    ),
  ],
).enableRLS();

// One calculation of a company's footprint for a period. Runs are never changed: recalculating
// makes a new run, and a report keeps the id of the run it was made from.
export const calculationRuns = pgTable(
  "calculation_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    periodFrom: date("period_from").notNull(),
    periodTo: date("period_to").notNull(),
    engineVersion: text("engine_version").notNull(),
    // [{id, version}] of every factor set, price index and VAT table the run used.
    factorSets: jsonb("factor_sets").notNull(),
    scope1Kg: numeric("scope1_kg", { precision: 20, scale: 6 }).notNull(),
    scope2LocationKg: numeric("scope2_location_kg", { precision: 20, scale: 6 }).notNull(),
    scope2MarketKg: numeric("scope2_market_kg", { precision: 20, scale: 6 }).notNull(),
    scope3Kg: numeric("scope3_kg", { precision: 20, scale: 6 }).notNull(),
    // Scope 1 + Scope 2 location-based + Scope 3. The market-based figure is never added in.
    totalKg: numeric("total_kg", { precision: 20, scale: 6 }).notNull(),
    lineCount: integer("line_count").notNull(),
    unfactoredCount: integer("unfactored_count").notNull(),
    triggeredBy: uuid("triggered_by").references(() => authUsers.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("calculation_runs_org_created_idx").on(t.organizationId, t.createdAt),
    check("calculation_runs_period", sql`${t.periodFrom} <= ${t.periodTo}`),
  ],
).enableRLS();

// Every line of a run with its full trail: what it came from, which factor, which method.
// Lines without a factor keep kg_co2e NULL and say why, so the UI can show them.
export const emissionLines = pgTable(
  "emission_lines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    runId: uuid("run_id")
      .notNull()
      .references(() => calculationRuns.id, { onDelete: "cascade" }),
    sourceType: emissionSourceType("source_type").notNull(),
    // A transaction or activity id. No foreign key: the run keeps its lines if the source goes.
    sourceId: uuid("source_id").notNull(),
    categoryCode: text("category_code").references(() => esgCategories.code),
    scope: smallint("scope"),
    s3Category: smallint("s3_category"),
    scope2Method: text("scope2_method"),
    method: emissionMethod("method"),
    qualityTier: smallint("quality_tier"),
    quantity: numeric("quantity", { precision: 20, scale: 6 }),
    unit: text("unit"),
    // The payment in euros as booked, and the amount the factor was applied to
    // (without VAT when the company gets the VAT back, at the factor's price year).
    spendEur: numeric("spend_eur", { precision: 20, scale: 6 }),
    spendEurFactorBasis: numeric("spend_eur_factor_basis", { precision: 20, scale: 6 }),
    factorId: text("factor_id"),
    factorSetId: text("factor_set_id"),
    factorSetVersion: integer("factor_set_version"),
    matchStep: text("match_step"),
    kgCo2e: numeric("kg_co2e", { precision: 20, scale: 6 }),
    unfactoredReason: text("unfactored_reason"),
    bookedMonth: date("booked_month").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("emission_lines_run_idx").on(t.runId),
    index("emission_lines_org_idx").on(t.organizationId),
    check("emission_lines_scope", sql`${t.scope} IS NULL OR ${t.scope} BETWEEN 1 AND 3`),
    check("emission_lines_tier", sql`${t.qualityTier} IS NULL OR ${t.qualityTier} BETWEEN 1 AND 4`),
    check(
      "emission_lines_factored",
      sql`(${t.kgCo2e} IS NOT NULL) <> (${t.unfactoredReason} IS NOT NULL)`,
    ),
  ],
).enableRLS();

// Measured quantities: litres of fuel, kWh of electricity, m3 of gas... (step 1.5).
// activity_type is the factor key the calculation looks up; category_code is the ESG category it
// counts under. A payment can carry at most one quantity, so it is never counted twice.
export const activityRecords = pgTable(
  "activity_records",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    activityType: text("activity_type").notNull(),
    categoryCode: text("category_code")
      .notNull()
      .references(() => esgCategories.code),
    quantity: numeric("quantity", { precision: 20, scale: 6 }).notNull(),
    unit: text("unit").notNull(),
    periodFrom: date("period_from").notNull(),
    periodTo: date("period_to").notNull(),
    siteId: uuid("site_id").references(() => sites.id, { onDelete: "set null" }),
    vehicleId: uuid("vehicle_id").references(() => vehicles.id, { onDelete: "set null" }),
    transactionId: uuid("transaction_id").references(() => transactions.id, {
      onDelete: "set null",
    }),
    source: activitySource("source").notNull().default("manual"),
    note: text("note"),
    createdBy: uuid("created_by").references(() => authUsers.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    index("activity_records_org_period_idx").on(t.organizationId, t.periodFrom),
    uniqueIndex("activity_records_transaction_key")
      .on(t.transactionId)
      .where(sql`${t.transactionId} IS NOT NULL`),
    check("activity_records_quantity_positive", sql`${t.quantity} > 0`),
    check("activity_records_period", sql`${t.periodFrom} <= ${t.periodTo}`),
    check("activity_records_type_format", sql`${t.activityType} ~ '^[a-z0-9_]+\\.[a-z0-9_.]+$'`),
    check("activity_records_note_length", sql`${t.note} IS NULL OR length(${t.note}) <= 500`),
  ],
).enableRLS();

// Issued reports (step 1.7). The snapshot holds everything the PDF and the verify page show; it
// is never edited. A correction is a new version and the old one becomes "superseded".
export const reportKind = pgEnum("report_kind", [
  "esg_passport",
  "vsme_basic",
  "vsme_comprehensive",
  "data_export",
]);
export const reportStatus = pgEnum("report_status", ["draft", "issued", "superseded", "revoked"]);

export const reports = pgTable(
  "reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    kind: reportKind("kind").notNull(),
    // The calculation the figures come from. Runs are never deleted on their own.
    runId: uuid("run_id").references(() => calculationRuns.id, { onDelete: "set null" }),
    periodFrom: date("period_from").notNull(),
    periodTo: date("period_to").notNull(),
    // Language chosen when issuing; the PDF can be printed in either language from the snapshot.
    locale: locale("locale").notNull(),
    version: integer("version").notNull(),
    status: reportStatus("status").notNull(),
    snapshot: jsonb("snapshot").notNull(),
    snapshotHash: text("snapshot_hash").notNull(),
    pdfPath: text("pdf_path"),
    verifyCode: text("verify_code").notNull(),
    issuedAt: timestamp("issued_at", { withTimezone: true }).notNull(),
    validUntil: date("valid_until").notNull(),
    issuedBy: uuid("issued_by").references(() => authUsers.id, { onDelete: "set null" }),
    supersededBy: uuid("superseded_by"),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokedBy: uuid("revoked_by").references(() => authUsers.id, { onDelete: "set null" }),
    revokeReason: text("revoke_reason"),
    assuredByOrgId: uuid("assured_by_org_id").references(() => organizations.id, {
      onDelete: "set null",
    }),
    assuredAt: timestamp("assured_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("reports_verify_code_key").on(t.verifyCode),
    uniqueIndex("reports_version_key").on(t.organizationId, t.kind, t.periodFrom, t.version),
    index("reports_org_idx").on(t.organizationId, t.issuedAt),
    check("reports_period", sql`${t.periodFrom} <= ${t.periodTo}`),
    check("reports_version_positive", sql`${t.version} >= 1`),
    check(
      "reports_verify_code_format",
      sql`${t.verifyCode} ~ '^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$'`,
    ),
    check("reports_hash_format", sql`${t.snapshotHash} ~ '^[0-9a-f]{64}$'`),
    check(
      "reports_revoked",
      sql`(${t.status} = 'revoked') = (${t.revokedAt} IS NOT NULL) AND (${t.revokeReason} IS NULL OR length(${t.revokeReason}) BETWEEN 3 AND 500)`,
    ),
  ],
).enableRLS();

// Views of the public verify page. No raw IP addresses: only salted hashes.
export const reportViews = pgTable(
  "report_views",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    reportId: uuid("report_id")
      .notNull()
      .references(() => reports.id, { onDelete: "cascade" }),
    viewedAt: timestamp("viewed_at", { withTimezone: true }).notNull().defaultNow(),
    ipHash: text("ip_hash"),
    userAgentHash: text("user_agent_hash"),
  },
  (t) => [index("report_views_report_idx").on(t.reportId, t.viewedAt)],
).enableRLS();

// ── Billing (step 1.8) ──────────────────────────────────────────────────────────
// One subscription per SME organisation. A new SME starts on a 14-day in-app trial (no card);
// paying moves it to a Stripe subscription. Rows are written only by the Stripe webhook
// (service role); members can read their own organisation's row.
export const subscriptionPlan = pgEnum("subscription_plan", ["trial", "starter", "growth"]);
export const subscriptionStatus = pgEnum("subscription_status", [
  "trialing",
  "active",
  "past_due",
  "unpaid",
  "canceled",
  "incomplete",
  "incomplete_expired",
  "paused",
]);
export const billingInterval = pgEnum("billing_interval", ["month", "year"]);

export const subscriptions = pgTable(
  "subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    plan: subscriptionPlan("plan").notNull().default("trial"),
    status: subscriptionStatus("status").notNull().default("trialing"),
    interval: billingInterval("interval"),
    seats: integer("seats").notNull().default(1),
    stripeCustomerId: text("stripe_customer_id"),
    stripeSubscriptionId: text("stripe_subscription_id"),
    stripePriceId: text("stripe_price_id"),
    trialEndsAt: timestamp("trial_ends_at", { withTimezone: true }),
    currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }),
    cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
    canceledAt: timestamp("canceled_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("subscriptions_org_key").on(t.organizationId),
    uniqueIndex("subscriptions_stripe_customer_key").on(t.stripeCustomerId),
    uniqueIndex("subscriptions_stripe_subscription_key").on(t.stripeSubscriptionId),
    check("subscriptions_seats_positive", sql`${t.seats} >= 1`),
    check("subscriptions_paid_has_interval", sql`${t.plan} = 'trial' OR ${t.interval} IS NOT NULL`),
  ],
).enableRLS();

// Stripe webhook events already handled, so a retried delivery is not processed twice.
export const stripeEvents = pgTable("stripe_events", {
  id: text("id").primaryKey(),
  type: text("type").notNull(),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  processedAt: timestamp("processed_at", { withTimezone: true }),
}).enableRLS();

// The app's own invoices (Bulgarian VAT Act, art. 114). Numbers come from one gap-free series of
// ten digits (invoice_series), shared by invoices and credit notes. Invoices are never changed or
// deleted: the law asks to keep them for 10 years, so they stay even if the organisation goes.
export const invoiceKind = pgEnum("invoice_kind", ["invoice", "credit_note"]);
export const vatTreatment = pgEnum("vat_treatment", [
  "standard",
  "reverse_charge",
  "outside_scope",
  "exempt",
]);

export const invoiceSeries = pgTable(
  "invoice_series",
  {
    id: smallint("id").primaryKey().default(1),
    // The number the next invoice gets. Set it once before the first invoice if the company
    // already used numbers in other software (one series for all of the seller's invoices).
    nextNumber: bigint("next_number", { mode: "number" }).notNull().default(1),
    ...timestamps,
  },
  (t) => [
    check("invoice_series_single_row", sql`${t.id} = 1`),
    check("invoice_series_range", sql`${t.nextNumber} BETWEEN 1 AND 9999999999`),
  ],
).enableRLS();

export const invoices = pgTable(
  "invoices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id").references(() => organizations.id, {
      onDelete: "set null",
    }),
    kind: invoiceKind("kind").notNull().default("invoice"),
    number: text("number").notNull(),
    issueDate: date("issue_date").notNull(),
    taxEventDate: date("tax_event_date").notNull(),
    currency: text("currency").notNull(),
    // Copies of the seller's and buyer's details as they were on the day (name, ЕИК, VAT no., address).
    seller: jsonb("seller").notNull(),
    buyer: jsonb("buyer").notNull(),
    // [{ code, period, quantity, unitCents, amountCents }]; text comes from the BG/EN messages.
    lines: jsonb("lines").notNull(),
    subtotalCents: bigint("subtotal_cents", { mode: "number" }).notNull(),
    vatCents: bigint("vat_cents", { mode: "number" }).notNull(),
    totalCents: bigint("total_cents", { mode: "number" }).notNull(),
    vatRate: numeric("vat_rate", { precision: 5, scale: 2 }),
    vatTreatment: vatTreatment("vat_treatment").notNull(),
    paymentMethod: text("payment_method").notNull().default("card"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    stripeInvoiceId: text("stripe_invoice_id"),
    relatedInvoiceId: uuid("related_invoice_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("invoices_number_key").on(t.number),
    uniqueIndex("invoices_stripe_invoice_key").on(t.stripeInvoiceId, t.kind),
    index("invoices_org_idx").on(t.organizationId, t.issueDate),
    check("invoices_number_format", sql`${t.number} ~ '^[0-9]{10}$'`),
    check("invoices_currency_format", sql`${t.currency} ~ '^[A-Z]{3}$'`),
    check(
      "invoices_totals",
      sql`${t.subtotalCents} + ${t.vatCents} = ${t.totalCents} AND ${t.vatCents} >= 0`,
    ),
    check(
      "invoices_vat_rate",
      sql`(${t.vatTreatment} = 'standard') = (${t.vatRate} IS NOT NULL AND ${t.vatRate} > 0)`,
    ),
    check(
      "invoices_credit_note_related",
      sql`(${t.kind} = 'credit_note') = (${t.relatedInvoiceId} IS NOT NULL)`,
    ),
  ],
).enableRLS();

// ── Roles (step 1.10) ───────────────────────────────────────────────────────────
// Contributors edit only the sections an owner or admin assigned to them
// (docs/plan/10-roles-permissions.md, "(A)"). Operators, admins and owners edit every section.
export const workSection = pgEnum("work_section", [
  "bank_files",
  "categories",
  "quantities",
  "footprint",
  "questionnaire",
  // Step 2.7: targets are owner/admin only; actions may be given to contributors.
  "action_plan",
]);

export const sectionAssignments = pgTable(
  "section_assignments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    membershipId: uuid("membership_id")
      .notNull()
      .references(() => memberships.id, { onDelete: "cascade" }),
    section: workSection("section").notNull(),
    assignedBy: uuid("assigned_by").references(() => authUsers.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("section_assignments_member_section_key").on(t.membershipId, t.section),
    index("section_assignments_org_idx").on(t.organizationId),
  ],
).enableRLS();

// Who changed roles, members, invitations, section assignments and access grants. Written only by
// database triggers; nobody can change or delete an entry.
export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    actorId: uuid("actor_id").references(() => authUsers.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    targetUserId: uuid("target_user_id").references(() => authUsers.id, { onDelete: "set null" }),
    // Old and new values, and the email or organisation name the entry is about.
    details: jsonb("details").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("audit_log_org_created_idx").on(t.organizationId, t.createdAt),
    check("audit_log_action_format", sql`${t.action} ~ '^[a-z_]+\\.[a-z_]+$'`),
  ],
).enableRLS();

// ── Questionnaire (step 2.1): the Voluntary Standard Basic Module, B1–B11 ─────────────────────
// Questions live in packages/esg-catalogue (vs-2026.yaml); answers are stored by datapoint code.
export const answerStatus = pgEnum("answer_status", [
  "draft",
  "complete",
  "not_applicable",
  "omitted",
]);

export const questionnaireAnswers = pgTable(
  "questionnaire_answers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    catalogueId: text("catalogue_id").notNull().default("vs-2026"),
    reportingYear: smallint("reporting_year").notNull(),
    datapointCode: text("datapoint_code").notNull(),
    // A decimal string, text, option key, or table rows. NULL when not applicable or omitted.
    value: jsonb("value"),
    status: answerStatus("status").notNull(),
    // Why it does not apply, or why it is omitted (Annex I para 22). Required for those two.
    reason: text("reason"),
    updatedBy: uuid("updated_by").references(() => authUsers.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("questionnaire_answers_key").on(
      t.organizationId,
      t.catalogueId,
      t.reportingYear,
      t.datapointCode,
    ),
    check("questionnaire_answers_year", sql`${t.reportingYear} between 2000 and 2100`),
    check("questionnaire_answers_code", sql`${t.datapointCode} ~ '^B[0-9]{1,2}\\.[a-z0-9_]+$'`),
    check(
      "questionnaire_answers_reason",
      sql`(${t.status} in ('not_applicable', 'omitted')) = (${t.reason} is not null and length(trim(${t.reason})) > 0) and (${t.status} not in ('not_applicable', 'omitted') or ${t.value} is null)`,
    ),
  ],
).enableRLS();

// Every change to an answer, written by a trigger. Nobody can change or delete it.
export const questionnaireAnswerHistory = pgTable(
  "questionnaire_answer_history",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    answerId: uuid("answer_id").notNull(),
    catalogueId: text("catalogue_id").notNull(),
    reportingYear: smallint("reporting_year").notNull(),
    datapointCode: text("datapoint_code").notNull(),
    value: jsonb("value"),
    status: answerStatus("status").notNull(),
    reason: text("reason"),
    changedBy: uuid("changed_by").references(() => authUsers.id, { onDelete: "set null" }),
    changedAt: timestamp("changed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("questionnaire_answer_history_answer_idx").on(t.answerId, t.changedAt)],
).enableRLS();

// Files that back up the answers (bills, waste statements, policies). The file itself is in the
// private Storage bucket "evidence" at <organization_id>/<year>/<section>/<id>.
export const evidenceFiles = pgTable(
  "evidence_files",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    reportingYear: smallint("reporting_year").notNull(),
    sectionCode: text("section_code").notNull(),
    storagePath: text("storage_path").notNull(),
    fileName: text("file_name").notNull(),
    contentType: text("content_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    sha256: text("sha256").notNull(),
    uploadedBy: uuid("uploaded_by").references(() => authUsers.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("evidence_files_path_key").on(t.storagePath),
    index("evidence_files_org_year_idx").on(t.organizationId, t.reportingYear, t.sectionCode),
    check("evidence_files_section", sql`${t.sectionCode} ~ '^B[0-9]{1,2}$'`),
    check("evidence_files_year", sql`${t.reportingYear} between 2000 and 2100`),
    check("evidence_files_size", sql`${t.sizeBytes} > 0 and ${t.sizeBytes} <= 10485760`),
    check("evidence_files_sha256", sql`${t.sha256} ~ '^[0-9a-f]{64}$'`),
    check(
      "evidence_files_path",
      sql`${t.storagePath} like ${t.organizationId}::text || '/' || ${t.reportingYear}::text || '/' || ${t.sectionCode} || '/%'`,
    ),
  ],
).enableRLS();

// ── CRM (step 2.3, docs/plan/04-data-model.md §8) ────────────────────────────
// The CRM belongs to a partner, bank or buyer workspace ("owner_org"). Its accounts are the
// companies in that workspace's portfolio; they may or may not use the platform themselves.

export const crmStageKind = pgEnum("crm_stage_kind", ["open", "closed"]);
export const crmRelatedType = pgEnum("crm_related_type", ["crm_account", "crm_contact"]);
export const taskStatus = pgEnum("task_status", ["open", "done"]);

export const crmPipelines = pgTable(
  "crm_pipelines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerOrgId: uuid("owner_org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    isDefault: boolean("is_default").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("crm_pipelines_default_key")
      .on(t.ownerOrgId)
      .where(sql`${t.isDefault}`),
  ],
).enableRLS();

export const crmStages = pgTable(
  "crm_stages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    pipelineId: uuid("pipeline_id")
      .notNull()
      .references(() => crmPipelines.id, { onDelete: "cascade" }),
    // Copied from the pipeline so row-level security needs no join.
    ownerOrgId: uuid("owner_org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    nameBg: text("name_bg").notNull(),
    nameEn: text("name_en").notNull(),
    position: smallint("position").notNull(),
    kind: crmStageKind("kind").notNull().default("open"),
  },
  (t) => [
    uniqueIndex("crm_stages_key").on(t.pipelineId, t.key),
    index("crm_stages_org_idx").on(t.ownerOrgId, t.position),
  ],
).enableRLS();

export const crmAccounts = pgTable(
  "crm_accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerOrgId: uuid("owner_org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    // The company's own organisation, once it is on the platform and linked (step 2.4).
    linkedOrgId: uuid("linked_org_id").references(() => organizations.id, {
      onDelete: "set null",
    }),
    name: text("name").notNull(),
    eik: text("eik"),
    naceCode: text("nace_code"),
    sizeBand: sizeBand("size_band"),
    city: text("city"),
    website: text("website"),
    relationshipManagerId: uuid("relationship_manager_id").references(() => authUsers.id, {
      onDelete: "set null",
    }),
    stageId: uuid("stage_id").references(() => crmStages.id, { onDelete: "set null" }),
    tags: text("tags")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    custom: jsonb("custom")
      .notNull()
      .default(sql`'{}'::jsonb`),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => authUsers.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("crm_accounts_eik_key")
      .on(t.ownerOrgId, t.eik)
      .where(sql`${t.eik} is not null`),
    index("crm_accounts_org_stage_idx").on(t.ownerOrgId, t.stageId),
    index("crm_accounts_tags_idx").using("gin", t.tags),
    check("crm_accounts_name", sql`length(trim(${t.name})) between 1 and 200`),
    check("crm_accounts_eik", sql`${t.eik} ~ '^[0-9]{9}([0-9]{4})?$'`),
    check("crm_accounts_tags", sql`cardinality(${t.tags}) <= 20`),
  ],
).enableRLS();

export const crmContacts = pgTable(
  "crm_contacts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerOrgId: uuid("owner_org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => crmAccounts.id, { onDelete: "cascade" }),
    fullName: text("full_name").notNull(),
    email: text("email"),
    phone: text("phone"),
    // Job title or role at the company, e.g. "Управител".
    role: text("role"),
    locale: locale("locale").notNull().default("bg"),
    // What the person agreed to, e.g. {"email": "2026-12-13"}.
    consent: jsonb("consent")
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdBy: uuid("created_by").references(() => authUsers.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    index("crm_contacts_account_idx").on(t.accountId),
    check("crm_contacts_name", sql`length(trim(${t.fullName})) between 1 and 200`),
    check("crm_contacts_email", sql`${t.email} ~* '^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$'`),
  ],
).enableRLS();

export const tasks = pgTable(
  "tasks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerOrgId: uuid("owner_org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    assigneeId: uuid("assignee_id").references(() => authUsers.id, { onDelete: "set null" }),
    dueDate: date("due_date"),
    status: taskStatus("status").notNull().default("open"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    relatedType: crmRelatedType("related_type"),
    relatedId: uuid("related_id"),
    createdBy: uuid("created_by").references(() => authUsers.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    index("tasks_org_status_idx").on(t.ownerOrgId, t.status, t.dueDate),
    index("tasks_related_idx").on(t.relatedType, t.relatedId),
    check("tasks_title", sql`length(trim(${t.title})) between 1 and 300`),
    check("tasks_related", sql`(${t.relatedType} is null) = (${t.relatedId} is null)`),
  ],
).enableRLS();

export const notes = pgTable(
  "notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerOrgId: uuid("owner_org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    authorId: uuid("author_id").references(() => authUsers.id, { onDelete: "set null" }),
    relatedType: crmRelatedType("related_type").notNull(),
    relatedId: uuid("related_id").notNull(),
    ...timestamps,
  },
  (t) => [
    index("notes_related_idx").on(t.relatedType, t.relatedId, t.createdAt),
    check("notes_body", sql`length(trim(${t.body})) between 1 and 10000`),
  ],
).enableRLS();

// The timeline. Written only by database triggers, never by people; nobody can change or delete it.
export const activities = pgTable(
  "activities",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerOrgId: uuid("owner_org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    actorUserId: uuid("actor_user_id").references(() => authUsers.id, { onDelete: "set null" }),
    actorOrgId: uuid("actor_org_id").references(() => organizations.id, { onDelete: "set null" }),
    relatedType: crmRelatedType("related_type").notNull(),
    relatedId: uuid("related_id").notNull(),
    payload: jsonb("payload")
      .notNull()
      .default(sql`'{}'::jsonb`),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("activities_related_idx").on(t.relatedType, t.relatedId, t.occurredAt)],
).enableRLS();

// ── Data requests (step 2.4) ─────────────────────────────────────────────────
// A bank, buyer or accounting firm asks a company in its CRM for ESG data. The company answers
// by sharing an issued ESG Passport. Status changes only through database functions.

export const dataRequestStatus = pgEnum("data_request_status", [
  "sent",
  "opened",
  "in_progress",
  "submitted",
  "accepted",
  "rejected",
  "declined",
  "withdrawn",
  "expired",
]);
export const dataRequestTemplate = pgEnum("data_request_template", [
  "carbon_snapshot",
  "vsme_basic",
]);

export const dataRequests = pgTable(
  "data_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requesterOrgId: uuid("requester_org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    // The requester's name as the company sees it (the company cannot read the requester's
    // organisation). Filled in by a trigger.
    requesterName: text("requester_name").notNull().default(""),
    recipientAccountId: uuid("recipient_account_id")
      .notNull()
      .references(() => crmAccounts.id, { onDelete: "cascade" }),
    // The company's own organisation, once known (matched by ЕИК, or claimed with the link).
    recipientOrgId: uuid("recipient_org_id").references(() => organizations.id, {
      onDelete: "set null",
    }),
    template: dataRequestTemplate("template").notNull(),
    reportingYear: smallint("reporting_year").notNull(),
    message: text("message"),
    dueDate: date("due_date"),
    status: dataRequestStatus("status").notNull().default("sent"),
    // Secret part of the link the requester sends to the company. Filled in by a trigger.
    token: text("token").notNull().default(""),
    sharedReportId: uuid("shared_report_id").references(() => reports.id, {
      onDelete: "set null",
    }),
    // What the company shared, as it was at submission (score, completeness, report code).
    submission: jsonb("submission"),
    // Why the company declined, or why the requester rejected the answer.
    responseNote: text("response_note"),
    // Reminder days (positive: after sending; negative: before the due date). Sent from step 2.8.
    reminderSchedule: jsonb("reminder_schedule")
      .notNull()
      .default(sql`'[7, 14, -3]'::jsonb`),
    createdBy: uuid("created_by").references(() => authUsers.id, { onDelete: "set null" }),
    openedAt: timestamp("opened_at", { withTimezone: true }),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    decidedBy: uuid("decided_by").references(() => authUsers.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    index("data_requests_requester_idx").on(t.requesterOrgId, t.status, t.createdAt),
    index("data_requests_recipient_idx").on(t.recipientOrgId, t.status, t.createdAt),
    index("data_requests_account_idx").on(t.recipientAccountId, t.createdAt),
    uniqueIndex("data_requests_token_key").on(t.token),
    check("data_requests_year", sql`${t.reportingYear} between 2000 and 2100`),
    check("data_requests_message", sql`${t.message} is null or length(${t.message}) <= 2000`),
    check(
      "data_requests_note",
      sql`${t.responseNote} is null or length(${t.responseNote}) <= 1000`,
    ),
  ],
).enableRLS();

// ── Share links (step 2.5) ─────────────────────────────────────────────────────
// An SME sends its ESG Passport to a bank, client or anyone else by link. The person who opens
// it needs no account. Each link has an expiry date, can be revoked, and counts its views.
export const shareLinks = pgTable(
  "share_links",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    reportId: uuid("report_id")
      .notNull()
      .references(() => reports.id, { onDelete: "cascade" }),
    // Secret part of the link. Filled in by a trigger.
    token: text("token").notNull().default(""),
    // Who the link is for, as the company writes it ("Банка ДСК, кредитен отдел").
    label: text("label").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokedBy: uuid("revoked_by").references(() => authUsers.id, { onDelete: "set null" }),
    createdBy: uuid("created_by").references(() => authUsers.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("share_links_token_key").on(t.token),
    index("share_links_org_idx").on(t.organizationId, t.createdAt),
    index("share_links_report_idx").on(t.reportId),
    check("share_links_label", sql`length(${t.label}) between 1 and 200`),
  ],
).enableRLS();

export const shareLinkViews = pgTable(
  "share_link_views",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    linkId: uuid("link_id")
      .notNull()
      .references(() => shareLinks.id, { onDelete: "cascade" }),
    viewedAt: timestamp("viewed_at", { withTimezone: true }).notNull().defaultNow(),
    // Salted, daily-changing hashes (lib/passport.ts visitorHash): views can be counted, people
    // can't be followed.
    ipHash: text("ip_hash"),
    userAgentHash: text("user_agent_hash"),
  },
  (t) => [index("share_link_views_link_idx").on(t.linkId, t.viewedAt)],
).enableRLS();

// ── Step 2.7: reduction targets and the action plan (docs/plan/02 M9) ──────────

/** Which emissions a target covers: Scope 1+2 (location-based), or Scope 1+2+3. */
export const targetScope = pgEnum("target_scope", ["s12", "s123"]);

export const reductionTargets = pgTable(
  "reduction_targets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    scope: targetScope("scope").notNull(),
    baseYear: smallint("base_year").notNull(),
    // The calculation the base comes from; base_kg is copied from it by a trigger.
    baseRunId: uuid("base_run_id").references(() => calculationRuns.id, { onDelete: "set null" }),
    baseKg: numeric("base_kg", { precision: 18, scale: 3 }).notNull().default("0"),
    targetYear: smallint("target_year").notNull(),
    reductionPct: numeric("reduction_pct", { precision: 5, scale: 2 }).notNull(),
    note: text("note"),
    createdBy: uuid("created_by").references(() => authUsers.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    // A target is never edited: a new one replaces it and the old one is archived.
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    archivedBy: uuid("archived_by").references(() => authUsers.id, { onDelete: "set null" }),
  },
  (t) => [
    uniqueIndex("reduction_targets_active_key")
      .on(t.organizationId, t.scope)
      .where(sql`${t.archivedAt} is null`),
    index("reduction_targets_org_idx").on(t.organizationId, t.createdAt),
    check(
      "reduction_targets_years",
      sql`${t.baseYear} between 2000 and 2100 and ${t.targetYear} > ${t.baseYear} and ${t.targetYear} <= ${t.baseYear} + 30`,
    ),
    check("reduction_targets_pct", sql`${t.reductionPct} > 0 and ${t.reductionPct} <= 100`),
    check("reduction_targets_note", sql`${t.note} is null or length(${t.note}) <= 1000`),
  ],
).enableRLS();

export const planActionStatus = pgEnum("plan_action_status", [
  "planned",
  "in_progress",
  "done",
  "dropped",
]);
export const costBand = pgEnum("cost_band", ["low", "medium", "high"]);

export const planActions = pgTable(
  "plan_actions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    // Key in the action library (packages/calc/src/action-library.ts); null for own actions.
    libraryKey: text("library_key"),
    title: text("title").notNull(),
    description: text("description"),
    ownerUserId: uuid("owner_user_id").references(() => authUsers.id, { onDelete: "set null" }),
    dueDate: date("due_date"),
    status: planActionStatus("status").notNull().default("planned"),
    // Estimated yearly reduction, kg CO2e. A rough estimate the company may change.
    estReductionKg: numeric("est_reduction_kg", { precision: 18, scale: 3 }),
    costBand: costBand("cost_band"),
    scope: smallint("scope"),
    // Set by a trigger when the status becomes "done".
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => authUsers.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedBy: uuid("updated_by").references(() => authUsers.id, { onDelete: "set null" }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("plan_actions_org_idx").on(t.organizationId, t.status),
    check("plan_actions_title", sql`length(${t.title}) between 1 and 200`),
    check(
      "plan_actions_description",
      sql`${t.description} is null or length(${t.description}) <= 2000`,
    ),
    check("plan_actions_estimate", sql`${t.estReductionKg} is null or ${t.estReductionKg} >= 0`),
    check("plan_actions_scope", sql`${t.scope} is null or ${t.scope} between 1 and 3`),
    check(
      "plan_actions_library_key",
      sql`${t.libraryKey} is null or ${t.libraryKey} ~ '^[a-z_]{2,40}$'`,
    ),
  ],
).enableRLS();

// ── Step 2.8: notifications and emails (docs/plan/02 M12), SME events only ─────

export const notificationKind = pgEnum("notification_kind", [
  "share_link_viewed",
  "report_issued",
  "passport_expiring",
  "passport_expired",
  "trial_ending",
  "action_due",
  "action_overdue",
  "data_stale",
  // Step 2.9
  "approval_requested",
  "approval_decided",
  // Step 2.10
  "support_access_requested",
  "break_glass_opened",
]);
/** How a member wants notification emails: each one at once, one daily digest, or none. */
export const emailMode = pgEnum("email_mode", ["instant", "daily", "off"]);

// Written only by database triggers and the reminder scan; members read their own and mark them
// read. dedupe_key makes every event notify a person at most once.
export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    kind: notificationKind("kind").notNull(),
    // Facts for the message text (ids, names, dates). Never personal data of outsiders.
    payload: jsonb("payload")
      .notNull()
      .default(sql`'{}'::jsonb`),
    dedupeKey: text("dedupe_key").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    readAt: timestamp("read_at", { withTimezone: true }),
    emailedAt: timestamp("emailed_at", { withTimezone: true }),
    // sent | skipped (no email service or turned off) | failed
    emailStatus: text("email_status"),
  },
  (t) => [
    uniqueIndex("notifications_dedupe_key").on(t.userId, t.dedupeKey),
    index("notifications_user_idx").on(t.userId, t.createdAt),
    index("notifications_unsent_idx")
      .on(t.createdAt)
      .where(sql`${t.emailedAt} is null`),
    check(
      "notifications_email_status",
      sql`${t.emailStatus} is null or ${t.emailStatus} in ('sent', 'skipped', 'failed')`,
    ),
  ],
).enableRLS();

export const notificationSettings = pgTable(
  "notification_settings",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    emailMode: emailMode("email_mode").notNull().default("instant"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.organizationId] })],
).enableRLS();

// ── Step 2.9: report approval (a second person signs off, docs/plan/10) ───────

export const approvalStatus = pgEnum("approval_status", [
  "pending",
  "approved",
  "rejected",
  "withdrawn",
  "used",
]);

// One request per report the company wants to issue. `content` is the report's snapshot without
// its "issue" block: issue_report() only accepts a report whose content equals an approved one.
export const reportApprovals = pgTable(
  "report_approvals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    kind: reportKind("kind").notNull(),
    periodFrom: date("period_from").notNull(),
    content: jsonb("content").notNull(),
    status: approvalStatus("status").notNull().default("pending"),
    note: text("note"),
    requestedBy: uuid("requested_by").references(() => authUsers.id, { onDelete: "set null" }),
    requestedAt: timestamp("requested_at", { withTimezone: true }).notNull().defaultNow(),
    decidedBy: uuid("decided_by").references(() => authUsers.id, { onDelete: "set null" }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    decisionNote: text("decision_note"),
    reportId: uuid("report_id").references(() => reports.id, { onDelete: "set null" }),
  },
  (t) => [
    index("report_approvals_org_idx").on(t.organizationId, t.kind, t.periodFrom, t.requestedAt),
    check("report_approvals_note", sql`${t.note} is null or length(${t.note}) <= 1000`),
    check(
      "report_approvals_decision_note",
      sql`${t.decisionNote} is null or length(${t.decisionNote}) <= 1000`,
    ),
  ],
).enableRLS();

// ── Step 2.10: platform staff (docs/plan/10 §2) ──────────────────────────────
// Our own team, kept apart from tenant memberships. No staff role reads tenant data by default:
// support needs the customer's consent (time-limited), break-glass a second staff approval.
export const platformRole = pgEnum("platform_role", [
  "platform_owner",
  "platform_admin",
  "support_agent",
  "data_steward",
  "support_readonly",
]);

export const platformStaff = pgTable("platform_staff", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => authUsers.id, { onDelete: "cascade" }),
  role: platformRole("role").notNull(),
  grantedBy: uuid("granted_by").references(() => authUsers.id, { onDelete: "set null" }),
  grantedAt: timestamp("granted_at", { withTimezone: true }).notNull().defaultNow(),
}).enableRLS();

/** Everything staff do, append-only. organization_id has no foreign key so history survives. */
export const staffAuditLog = pgTable(
  "staff_audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    actorId: uuid("actor_id"),
    action: text("action").notNull(),
    organizationId: uuid("organization_id"),
    details: jsonb("details").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("staff_audit_log_created_idx").on(t.createdAt),
    index("staff_audit_log_org_idx").on(t.organizationId, t.createdAt),
    check("staff_audit_log_action_format", sql`${t.action} ~ '^[a-z_]+\\.[a-z_]+$'`),
  ],
).enableRLS();

/** Internal support notes about a customer. Never shown to the customer. */
export const staffNotes = pgTable(
  "staff_notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    authorId: uuid("author_id").references(() => authUsers.id, { onDelete: "set null" }),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("staff_notes_org_idx").on(t.organizationId, t.createdAt),
    check("staff_notes_body", sql`length(${t.body}) between 1 and 4000`),
  ],
).enableRLS();

/** consent: the customer allowed it. break_glass: a second staff member allowed it (24 h). */
export const supportAccessKind = pgEnum("support_access_kind", ["consent", "break_glass"]);
export const supportAccessStatus = pgEnum("support_access_status", [
  "requested",
  "active",
  "declined",
  "ended",
]);

/** Read-only access of one staff member to one organisation, for a limited time. */
export const supportAccess = pgTable(
  "support_access",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    staffUserId: uuid("staff_user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    kind: supportAccessKind("kind").notNull(),
    status: supportAccessStatus("status").notNull().default("requested"),
    reason: text("reason").notNull(),
    requestedAt: timestamp("requested_at", { withTimezone: true }).notNull().defaultNow(),
    decidedBy: uuid("decided_by").references(() => authUsers.id, { onDelete: "set null" }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    minutes: integer("minutes"),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    endedBy: uuid("ended_by").references(() => authUsers.id, { onDelete: "set null" }),
  },
  (t) => [
    index("support_access_org_idx").on(t.organizationId, t.requestedAt),
    index("support_access_staff_idx").on(t.staffUserId, t.status),
    check("support_access_reason", sql`length(${t.reason}) between 10 and 1000`),
    check("support_access_minutes", sql`${t.minutes} is null or ${t.minutes} between 1 and 1440`),
    check(
      "support_access_active_has_expiry",
      sql`${t.status} <> 'active' or ${t.expiresAt} is not null`,
    ),
  ],
).enableRLS();

// ── Step 2.11: launch readiness ──────────────────────────────────────────────
/** Who accepted which version of the terms, privacy notice or data processing agreement. */
export const legalDocument = pgEnum("legal_document", ["terms", "privacy", "dpa"]);
export const legalAcceptances = pgTable(
  "legal_acceptances",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    // Set for the DPA, which the user accepts on behalf of the organisation (the controller).
    organizationId: uuid("organization_id").references(() => organizations.id, {
      onDelete: "cascade",
    }),
    document: legalDocument("document").notNull(),
    version: text("version").notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("legal_acceptances_user_idx").on(t.userId, t.document),
    check("legal_acceptances_version", sql`${t.version} ~ '^[0-9a-z.-]{1,40}$'`),
    check(
      "legal_acceptances_dpa_has_org",
      sql`(${t.document} = 'dpa') = (${t.organizationId} is not null)`,
    ),
  ],
).enableRLS();

/** Feedback from the app (pilot companies first). Read by our support team. */
export const feedbackKind = pgEnum("feedback_kind", ["problem", "idea", "question", "praise"]);
export const feedback = pgTable(
  "feedback",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id").references(() => organizations.id, {
      onDelete: "set null",
    }),
    userId: uuid("user_id").references(() => authUsers.id, { onDelete: "set null" }),
    kind: feedbackKind("kind").notNull(),
    message: text("message").notNull(),
    page: text("page"),
    rating: smallint("rating"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    handledAt: timestamp("handled_at", { withTimezone: true }),
  },
  (t) => [
    index("feedback_created_idx").on(t.createdAt),
    check("feedback_message", sql`length(${t.message}) between 3 and 4000`),
    check("feedback_page", sql`${t.page} is null or length(${t.page}) <= 300`),
    check("feedback_rating", sql`${t.rating} is null or ${t.rating} between 1 and 5`),
  ],
).enableRLS();
