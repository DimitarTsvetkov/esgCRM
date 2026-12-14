import "server-only";
import { generateVerifyCode, snapshotHash, validUntil } from "@esg/pdf";
import type { Locale } from "@esg/i18n";
import { loadDashboard } from "./dashboard";
import { issueErrorOf, REPORT_COLUMNS, type ReportRow } from "./passport";
import { buildPassportSnapshot } from "./passport-core";
import { isSmall, loadAnswers, loadOrgFacts, type Answer } from "./questionnaire";
import { createClient } from "./supabase/server";
import {
  buildVsmeSnapshot,
  openSections,
  vsmePreflight,
  type VsmeOrg,
  type VsmePreflight,
} from "./vsme-core";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export async function listVsmeReports(supabase: Supabase, orgId: string): Promise<ReportRow[]> {
  const { data } = await supabase
    .from("reports")
    .select(REPORT_COLUMNS)
    .eq("organization_id", orgId)
    .eq("kind", "vsme_basic")
    .order("period_from", { ascending: false })
    .order("version", { ascending: false })
    .limit(200);
  return (data ?? []) as ReportRow[];
}

async function loadOrg(supabase: Supabase, orgId: string) {
  const { data } = await supabase
    .from("organizations")
    .select("legal_name, eik, nace_code, country, employees_fte, headcount, revenue_eur")
    .eq("id", orgId)
    .maybeSingle();
  return data as
    | (VsmeOrg & {
        employees_fte: string | number | null;
        headcount: number | null;
        revenue_eur: string | number | null;
      })
    | null;
}

export interface VsmeReadiness {
  checks: VsmePreflight[];
  ready: boolean;
  open: Array<{ code: string; done: number; required: number }>;
  answers: Map<string, Answer>;
  small: boolean;
  hasCalculation: boolean;
}

export async function vsmeReadiness(
  supabase: Supabase,
  orgId: string,
  year: number,
): Promise<VsmeReadiness & { org: Awaited<ReturnType<typeof loadOrg>> }> {
  const [org, answers, facts, dashboard] = await Promise.all([
    loadOrg(supabase, orgId),
    loadAnswers(supabase, orgId, year),
    loadOrgFacts(supabase, orgId),
    loadDashboard(supabase, orgId, year),
  ]);
  const small = isSmall(answers, facts);
  const checks: VsmePreflight[] = org
    ? vsmePreflight(org, answers, small)
    : [{ key: "eik", ok: false }];
  return {
    org,
    checks,
    ready: checks.every((c) => c.ok),
    open: openSections(answers, small),
    answers,
    small,
    hasCalculation: dashboard?.run.year === year,
  };
}

export type VsmeIssueError = "not_ready" | "failed" | "plan_required" | "approval_required";

type Issue = { verifyCode: string; version: number; issuedAt: Date; validUntil: string };

/**
 * Everything a VSME Basic report of `year` would hold, ready to be frozen with an issue block.
 * Null when the year is not ready. The same content is what a second person approves.
 */
export async function prepareVsme(supabase: Supabase, orgId: string, year: number) {
  const { org, ready, answers, small } = await vsmeReadiness(supabase, orgId, year);
  if (!ready || !org) return null;
  const dashboard = await loadDashboard(supabase, orgId, year);
  const run = dashboard && dashboard.run.year === year ? dashboard : null;
  return {
    runId: run?.run.id ?? null,
    build: (issue: Issue) => {
      // The calculation part is frozen exactly as a passport would freeze it.
      const calculation = run ? buildPassportSnapshot(run, org, issue) : null;
      return buildVsmeSnapshot({ org, year, answers, small, calculation, issue });
    },
  };
}

/** Freezes the year's questionnaire (and calculation, if any) into a new report version. */
export async function issueVsmeReport(
  supabase: Supabase,
  orgId: string,
  year: number,
  locale: Locale,
): Promise<{ id: string } | { error: VsmeIssueError }> {
  const prepared = await prepareVsme(supabase, orgId, year);
  if (!prepared) return { error: "not_ready" };

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const { data: last } = await supabase
      .from("reports")
      .select("version")
      .eq("organization_id", orgId)
      .eq("kind", "vsme_basic")
      .eq("period_from", `${year}-01-01`)
      .order("version", { ascending: false })
      .limit(1)
      .maybeSingle();
    const version = ((last?.version as number | undefined) ?? 0) + 1;
    const issuedAt = new Date();
    const snapshot = prepared.build({
      verifyCode: generateVerifyCode(),
      version,
      issuedAt,
      validUntil: validUntil(issuedAt),
    });
    const { data, error } = await supabase.rpc("issue_report", {
      report: {
        organization_id: orgId,
        kind: "vsme_basic",
        run_id: prepared.runId,
        period_from: snapshot.period.from,
        period_to: snapshot.period.to,
        locale,
        version,
        snapshot,
        snapshot_hash: snapshotHash(snapshot),
        verify_code: snapshot.issue.verifyCode,
        issued_at: snapshot.issue.issuedAt,
        valid_until: snapshot.issue.validUntil,
      },
    });
    if (!error) return { id: data as string };
    const known = issueErrorOf(error.message);
    if (known) return { error: known };
    const retry = error.code === "23505" || error.message.includes("version_conflict");
    console.error("issue_report (vsme) failed", error.message);
    if (!retry) break;
  }
  return { error: "failed" };
}
