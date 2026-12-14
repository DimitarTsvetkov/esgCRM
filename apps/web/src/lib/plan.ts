import "server-only";
import { Decimal } from "@esg/calc";
import { loadMembers } from "./crm";
import type { CostBandValue, PlanStatus, Target, TargetScope, YearTotals } from "./plan-core";
import { createClient } from "./supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;
const PAGE = 1000;

export interface PlanAction {
  id: string;
  libraryKey: string | null;
  title: string;
  description: string | null;
  ownerUserId: string | null;
  dueDate: string | null;
  status: PlanStatus;
  estKg: string | null;
  costBand: CostBandValue | null;
  scope: number | null;
  completedAt: string | null;
}

/** Latest footprint run of each calendar year (full-year runs only), oldest first. */
export async function loadYearTotals(supabase: Supabase, org: string): Promise<YearTotals[]> {
  const { data, error } = await supabase
    .from("calculation_runs")
    .select("id, period_from, period_to, created_at, scope1_kg, scope2_location_kg, scope3_kg")
    .eq("organization_id", org)
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) throw error;
  const byYear = new Map<number, YearTotals>();
  for (const r of data ?? []) {
    const from = String(r.period_from);
    if (!from.endsWith("-01-01")) continue;
    const year = Number(from.slice(0, 4));
    if (byYear.has(year)) continue;
    byYear.set(year, {
      year,
      runId: r.id as string,
      scope1: String(r.scope1_kg),
      scope2Location: String(r.scope2_location_kg),
      scope3: String(r.scope3_kg),
    });
  }
  return [...byYear.values()].sort((a, b) => a.year - b.year);
}

/** kg CO2e per category in one run (market-based Scope 2 left out, as everywhere else). */
export async function loadCategoryKg(
  supabase: Supabase,
  runId: string,
): Promise<Record<string, string>> {
  const sums = new Map<string, Decimal>();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("emission_lines")
      .select("category_code, scope2_method, kg_co2e")
      .eq("run_id", runId)
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw error;
    for (const l of data ?? []) {
      if (l.kg_co2e == null || l.scope2_method === "market" || !l.category_code) continue;
      const code = l.category_code as string;
      sums.set(code, (sums.get(code) ?? new Decimal(0)).plus(l.kg_co2e));
    }
    if (!data || data.length < PAGE) break;
  }
  return Object.fromEntries([...sums].map(([k, v]) => [k, v.toFixed()]));
}

export async function loadTargets(supabase: Supabase, org: string): Promise<Target[]> {
  const { data, error } = await supabase
    .from("reduction_targets")
    .select("id, scope, base_year, base_kg, target_year, reduction_pct, note")
    .eq("organization_id", org)
    .is("archived_at", null)
    .order("scope");
  if (error) throw error;
  return (data ?? []).map((r) => ({
    id: r.id as string,
    scope: r.scope as TargetScope,
    baseYear: Number(r.base_year),
    baseKg: String(r.base_kg),
    targetYear: Number(r.target_year),
    reductionPct: String(r.reduction_pct),
    note: (r.note as string | null) ?? null,
  }));
}

const STATUS_ORDER: Record<PlanStatus, number> = {
  in_progress: 0,
  planned: 1,
  done: 2,
  dropped: 3,
};

export async function loadActions(supabase: Supabase, org: string): Promise<PlanAction[]> {
  const { data, error } = await supabase
    .from("plan_actions")
    .select(
      "id, library_key, title, description, owner_user_id, due_date, status, est_reduction_kg, cost_band, scope, completed_at, created_at",
    )
    .eq("organization_id", org)
    .order("created_at")
    .limit(500);
  if (error) throw error;
  return (data ?? [])
    .map((r) => ({
      id: r.id as string,
      libraryKey: (r.library_key as string | null) ?? null,
      title: r.title as string,
      description: (r.description as string | null) ?? null,
      ownerUserId: (r.owner_user_id as string | null) ?? null,
      dueDate: (r.due_date as string | null) ?? null,
      status: r.status as PlanStatus,
      estKg: r.est_reduction_kg == null ? null : String(r.est_reduction_kg),
      costBand: (r.cost_band as CostBandValue | null) ?? null,
      scope: r.scope == null ? null : Number(r.scope),
      completedAt: (r.completed_at as string | null) ?? null,
    }))
    .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status]);
}

export async function loadPlan(supabase: Supabase, org: string) {
  const [totals, targets, actions, members] = await Promise.all([
    loadYearTotals(supabase, org),
    loadTargets(supabase, org),
    loadActions(supabase, org),
    loadMembers(supabase, org),
  ]);
  const latest = totals.at(-1) ?? null;
  const categoryKg = latest ? await loadCategoryKg(supabase, latest.runId) : {};
  return { totals, targets, actions, members, latest, categoryKg };
}
