import "server-only";
import { Decimal, scoreOf, type ScoreResult } from "@esg/calc";
import { isSmall, loadAnswers, loadOrgFacts, questionnaireYear } from "./questionnaire";
import { createClient } from "./supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;
const PAGE = 1000;

/** The latest footprint run of the calendar year, with the emissions measured from quantities. */
async function loadRun(supabase: Supabase, org: string, year: number) {
  const { data: run } = await supabase
    .from("calculation_runs")
    .select("id, scope3_kg")
    .eq("organization_id", org)
    .eq("period_from", `${year}-01-01`)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!run) return null;
  let total = new Decimal(0);
  let activity = new Decimal(0);
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("emission_lines")
      .select("method, scope2_method, kg_co2e")
      .eq("run_id", run.id)
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw error;
    for (const l of data ?? []) {
      // Market-based Scope 2 is reported apart and never added in (same as the dashboard).
      if (l.kg_co2e == null || l.scope2_method === "market") continue;
      total = total.plus(l.kg_co2e);
      if (l.method !== "spend") activity = activity.plus(l.kg_co2e);
    }
    if (!data || data.length < PAGE) break;
  }
  return {
    scope3Kg: String(run.scope3_kg),
    totalKg: total.toFixed(),
    activityKg: activity.toFixed(),
  };
}

/** The action plan as the score sees it: an active target and actions under way or done. */
export async function loadPlanFacts(supabase: Supabase, org: string) {
  const [targets, actions] = await Promise.all([
    supabase
      .from("reduction_targets")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", org)
      .is("archived_at", null),
    supabase
      .from("plan_actions")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", org)
      .in("status", ["in_progress", "done"]),
  ]);
  if (targets.error) throw targets.error;
  if (actions.error) throw actions.error;
  return { hasTarget: (targets.count ?? 0) > 0, activeActions: actions.count ?? 0 };
}

export interface LoadedScore {
  year: number;
  years: number[];
  result: ScoreResult;
}

export async function loadScore(
  supabase: Supabase,
  org: string,
  requestedYear?: string,
): Promise<LoadedScore> {
  const facts = await loadOrgFacts(supabase, org);
  const { year, years } = questionnaireYear(requestedYear, facts.reportingYear);
  const answers = await loadAnswers(supabase, org, year);
  const [run, plan] = await Promise.all([
    loadRun(supabase, org, year),
    loadPlanFacts(supabase, org),
  ]);
  const result = scoreOf({ answers, run, plan, small: isSmall(answers, facts) });
  return { year, years, result };
}
