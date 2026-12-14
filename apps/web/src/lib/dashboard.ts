import "server-only";
import { summariseLines, type DashboardLine, type Summary } from "./dashboard-core";
import { createClient } from "./supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

// PostgREST returns at most 1000 rows per request (supabase/config.toml max_rows).
const PAGE = 1000;

export interface RunTotals {
  id: string;
  year: number;
  createdAt: string;
  scope1: number;
  scope2Location: number;
  scope2Market: number;
  scope3: number;
  total: number;
  engineVersion: string;
  factorSets: Array<{ id: string; version: number }>;
}

export interface Dashboard {
  run: RunTotals;
  previous: RunTotals | null;
  /** Years that have at least one run, newest first. */
  years: number[];
  summary: Summary;
  intensity: {
    /** kg CO₂e per employee (FTE, else headcount). */
    perEmployee: number | null;
    /** kg CO₂e per €1 million of revenue. */
    perMillionEur: number | null;
  };
}

const RUN_COLUMNS =
  "id, period_from, created_at, scope1_kg, scope2_location_kg, scope2_market_kg, scope3_kg, total_kg, engine_version, factor_sets";

function toTotals(r: Record<string, unknown>): RunTotals {
  return {
    id: r.id as string,
    year: Number(String(r.period_from).slice(0, 4)),
    createdAt: r.created_at as string,
    scope1: Number(r.scope1_kg),
    scope2Location: Number(r.scope2_location_kg),
    scope2Market: Number(r.scope2_market_kg),
    scope3: Number(r.scope3_kg),
    total: Number(r.total_kg),
    engineVersion: r.engine_version as string,
    factorSets: (r.factor_sets as Array<{ id: string; version: number }> | null) ?? [],
  };
}

async function latestRun(supabase: Supabase, orgId: string, year: number) {
  const { data } = await supabase
    .from("calculation_runs")
    .select(RUN_COLUMNS)
    .eq("organization_id", orgId)
    .eq("period_from", `${year}-01-01`)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data ? toTotals(data) : null;
}

/**
 * Loads what the dashboard shows: the latest run of the chosen year (default: the year of the
 * most recent run), the latest run of the year before, and the run's lines summed for charts.
 * Returns null when the company has not calculated a footprint yet.
 */
export async function loadDashboard(
  supabase: Supabase,
  orgId: string,
  requestedYear?: number,
): Promise<Dashboard | null> {
  const { data: runs } = await supabase
    .from("calculation_runs")
    .select("period_from, created_at")
    .eq("organization_id", orgId)
    .order("created_at", { ascending: false })
    .limit(500);
  if (!runs || runs.length === 0) return null;
  const years = [...new Set(runs.map((r) => Number(String(r.period_from).slice(0, 4))))].sort(
    (a, b) => b - a,
  );
  const year =
    requestedYear && years.includes(requestedYear)
      ? requestedYear
      : Number(String(runs[0]!.period_from).slice(0, 4));

  const [run, previous, org] = await Promise.all([
    latestRun(supabase, orgId, year),
    latestRun(supabase, orgId, year - 1),
    supabase
      .from("organizations")
      .select("revenue_eur, employees_fte, headcount")
      .eq("id", orgId)
      .maybeSingle()
      .then((r) => r.data),
  ]);
  if (!run) return null;

  const lines: DashboardLine[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("emission_lines")
      .select(
        "category_code, scope, method, scope2_method, spend_eur, kg_co2e, unfactored_reason, booked_month, quantity, unit",
      )
      .eq("run_id", run.id)
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw error;
    lines.push(...((data ?? []) as DashboardLine[]));
    if (!data || data.length < PAGE) break;
  }

  const employees = Number(org?.employees_fte ?? 0) || Number(org?.headcount ?? 0) || null;
  const revenue = Number(org?.revenue_eur ?? 0) || null;
  return {
    run,
    previous,
    years,
    summary: summariseLines(lines),
    intensity: {
      perEmployee: employees ? run.total / employees : null,
      perMillionEur: revenue ? run.total / (revenue / 1_000_000) : null,
    },
  };
}
