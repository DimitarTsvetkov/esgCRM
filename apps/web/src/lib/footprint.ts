import "server-only";
import {
  calculateRun,
  ENGINE_VERSION,
  type ActivityInput,
  type RunResult,
  type TransactionInput,
} from "@esg/calc";
import { createClient } from "./supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

// PostgREST returns at most 1000 rows per request (supabase/config.toml max_rows).
const PAGE = 1000;
const MAX_TRANSACTIONS = 50_000;

export interface CalculationOutcome {
  runId: string | null;
  result: RunResult | null;
  error?: "too_many" | "failed" | "plan_required";
}

async function loadTransactions(
  supabase: Supabase,
  orgId: string,
  year: number,
): Promise<TransactionInput[] | null> {
  const rows: TransactionInput[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("transactions")
      .select("id, category_code, amount_eur, booked_at, direction, excluded")
      .eq("organization_id", orgId)
      .gte("booked_at", `${year}-01-01`)
      .lte("booked_at", `${year}-12-31`)
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw error;
    for (const r of data ?? []) {
      rows.push({
        id: r.id as string,
        category: (r.category_code as string | null) ?? null,
        amountEur: r.amount_eur === null ? null : String(r.amount_eur),
        bookedAt: r.booked_at as string,
        direction: r.direction as "in" | "out",
        excluded: Boolean(r.excluded),
      });
    }
    if (rows.length > MAX_TRANSACTIONS) return null;
    if (!data || data.length < PAGE) return rows;
  }
}

export async function loadActivities(
  supabase: Supabase,
  orgId: string,
  year: number,
): Promise<ActivityInput[]> {
  const rows: ActivityInput[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("activity_records")
      .select("id, activity_type, quantity, unit, period_from, period_to, transaction_id")
      .eq("organization_id", orgId)
      .gte("period_from", `${year}-01-01`)
      .lte("period_from", `${year}-12-31`)
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw error;
    for (const r of data ?? []) {
      rows.push({
        id: r.id as string,
        category: r.activity_type as string,
        quantity: String(r.quantity),
        unit: r.unit as string,
        periodFrom: r.period_from as string,
        periodTo: r.period_to as string,
        ...(r.transaction_id ? { transactionId: r.transaction_id as string } : {}),
      });
    }
    if (!data || data.length < PAGE) return rows;
  }
}

/** Calculates the footprint of one calendar year and saves it as a new, unchangeable run. */
export async function runCalculation(
  supabase: Supabase,
  orgId: string,
  year: number,
): Promise<CalculationOutcome> {
  const { data: org } = await supabase
    .from("organizations")
    .select("vat_no")
    .eq("id", orgId)
    .maybeSingle();
  const transactions = await loadTransactions(supabase, orgId, year);
  if (transactions === null) return { runId: null, result: null, error: "too_many" };

  // Quantities (litres, kWh...) count first; a payment with a quantity is not counted again.
  const activities = await loadActivities(supabase, orgId, year);
  const result = calculateRun({
    region: "BG",
    activities,
    transactions,
    vatRegistered: Boolean(org?.vat_no),
  });

  const lines = [
    ...result.lines.map((l) => ({
      source_type: l.sourceType,
      source_id: l.sourceId,
      category_code: l.categoryCode,
      scope: l.scope,
      s3_category: l.sourceType === "transaction" ? l.s3Category : null,
      scope2_method: l.sourceType === "activity" ? (l.scope2Method ?? null) : null,
      method: l.method,
      quality_tier: l.qualityTier,
      quantity: l.sourceType === "activity" ? l.quantity : null,
      unit: l.sourceType === "activity" ? l.unit : null,
      spend_eur: l.sourceType === "transaction" ? l.spendEur.toString() : null,
      spend_eur_factor_basis:
        l.sourceType === "transaction" ? l.spendEurFactorBasis.toFixed(6) : null,
      factor_id: l.factorId,
      factor_set_id: l.factorSetId,
      factor_set_version: l.factorSetVersion,
      match_step: l.matchStep,
      kg_co2e: l.kgCo2e.toFixed(6),
      booked_month: l.bookedMonth,
    })),
    ...result.unfactored.map((u) => ({
      source_type: u.sourceType,
      source_id: u.sourceId,
      category_code: u.categoryCode,
      quantity: u.quantity ?? null,
      unit: u.unit ?? null,
      spend_eur: u.spendEur?.toString() ?? null,
      unfactored_reason: u.reason,
      booked_month: u.bookedMonth,
    })),
  ];
  const run = {
    organization_id: orgId,
    period_from: `${year}-01-01`,
    period_to: `${year}-12-31`,
    engine_version: ENGINE_VERSION,
    factor_sets: result.factorSets,
    scope1_kg: result.totals.scope1Kg.toFixed(6),
    scope2_location_kg: result.totals.scope2LocationKg.toFixed(6),
    scope2_market_kg: result.totals.scope2MarketKg.toFixed(6),
    scope3_kg: result.totals.scope3Kg.toFixed(6),
    total_kg: result.totals.totalKg.toFixed(6),
    line_count: result.lines.length,
    unfactored_count: result.unfactored.length,
  };
  const { data, error } = await supabase.rpc("save_calculation_run", { run, lines });
  if (error) {
    console.error("save_calculation_run failed", error.message);
    const reason = error.message.includes("plan_required") ? "plan_required" : "failed";
    return { runId: null, result, error: reason };
  }
  return { runId: data as string, result };
}
