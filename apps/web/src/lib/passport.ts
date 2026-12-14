import "server-only";
import { createHash } from "node:crypto";
import type { Locale } from "@esg/i18n";
import { generateVerifyCode, snapshotHash, validUntil, type ReportStatus } from "@esg/pdf";
import { loadDashboard } from "./dashboard";
import { esgHighlights, snapshotScore } from "./esg-core";
import { siteUrl } from "./env";
import {
  buildPassportSnapshot,
  preflight,
  type PassportOrg,
  type PreflightCheck,
} from "./passport-core";
import { loadAnswers } from "./questionnaire";
import { loadActions, loadTargets } from "./plan";
import { buildSnapshotPlan } from "./plan-core";
import { loadScore } from "./score";
import { createClient } from "./supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export interface ReportRow {
  id: string;
  period_from: string;
  period_to: string;
  locale: Locale;
  version: number;
  status: "draft" | "issued" | "superseded" | "revoked";
  verify_code: string;
  issued_at: string;
  valid_until: string;
  revoked_at: string | null;
  revoke_reason: string | null;
  snapshot_hash: string;
}

export const REPORT_COLUMNS =
  "id, period_from, period_to, locale, version, status, verify_code, issued_at, valid_until, revoked_at, revoke_reason, snapshot_hash";

async function loadOrg(supabase: Supabase, orgId: string): Promise<PassportOrg | null> {
  const { data } = await supabase
    .from("organizations")
    .select("legal_name, eik, nace_code, country, employees_fte, headcount, revenue_eur")
    .eq("id", orgId)
    .maybeSingle();
  return (data as PassportOrg | null) ?? null;
}

export async function listReports(supabase: Supabase, orgId: string): Promise<ReportRow[]> {
  const { data } = await supabase
    .from("reports")
    .select(REPORT_COLUMNS)
    .eq("organization_id", orgId)
    .eq("kind", "esg_passport")
    .order("period_from", { ascending: false })
    .order("version", { ascending: false })
    .limit(200);
  return (data ?? []) as ReportRow[];
}

/** The checks shown before issuing, for the chosen year (default: the latest calculated one). */
export async function passportReadiness(supabase: Supabase, orgId: string, year?: number) {
  const [dashboard, org] = await Promise.all([
    loadDashboard(supabase, orgId, year),
    loadOrg(supabase, orgId),
  ]);
  const checks: PreflightCheck[] = org
    ? preflight(dashboard, org)
    : [{ key: "calculation", ok: false }];
  return { dashboard, org, checks, ready: checks.every((c) => c.ok) };
}

export type IssueError = "not_ready" | "failed" | "plan_required" | "approval_required";

type Issue = Parameters<typeof buildPassportSnapshot>[2];

/**
 * Everything a passport of `year` would hold, ready to be frozen with an issue block. Null when
 * the year is not ready. The same content is what a second person approves (step 2.9).
 */
export async function preparePassport(supabase: Supabase, orgId: string, year: number) {
  const { dashboard, org, ready } = await passportReadiness(supabase, orgId, year);
  if (!ready || !dashboard || !org || dashboard.run.year !== year) return null;
  // Passport v2: the ESG score and the questionnaire highlights of the same year.
  const [score, answers, targets, actions] = await Promise.all([
    loadScore(supabase, orgId, String(year)),
    loadAnswers(supabase, orgId, year),
    loadTargets(supabase, orgId),
    loadActions(supabase, orgId),
  ]);
  const esg = {
    score: score.year === year ? snapshotScore(score.result) : null,
    highlights: esgHighlights(answers),
    plan: buildSnapshotPlan(targets, actions),
  };
  return {
    runId: dashboard.run.id,
    build: (issue: Issue) => buildPassportSnapshot(dashboard, org, issue, esg),
  };
}

/** Freezes the latest calculation of the year into a snapshot and issues it as a new version. */
export async function issuePassport(
  supabase: Supabase,
  orgId: string,
  year: number,
  locale: Locale,
): Promise<{ id: string } | { error: IssueError }> {
  const prepared = await preparePassport(supabase, orgId, year);
  if (!prepared) return { error: "not_ready" };

  // Two tries: a clash of verify codes (60 random bits) or of version numbers is retried once.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const { data: last } = await supabase
      .from("reports")
      .select("version")
      .eq("organization_id", orgId)
      .eq("kind", "esg_passport")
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
        kind: "esg_passport",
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
    console.error("issue_report failed", error.message);
    if (!retry) break;
  }
  return { error: "failed" };
}

/** Errors of issue_report that the page explains; others are logged and shown as "failed". */
export function issueErrorOf(message: string): "plan_required" | "approval_required" | null {
  if (message.includes("plan_required")) return "plan_required";
  if (message.includes("approval_required")) return "approval_required";
  return null;
}

/** "expired" is not stored: an issued report becomes expired when its valid-until date passes. */
export function displayStatus(r: Pick<ReportRow, "status" | "valid_until">): ReportStatus {
  if (r.status === "issued" && r.valid_until < new Date().toISOString().slice(0, 10))
    return "expired";
  return r.status === "draft" ? "issued" : r.status;
}

export function verifyUrl(locale: Locale, code: string): string {
  return `${siteUrl()}/${locale}/v/${code}`;
}

/**
 * Salted, daily-changing hash of a visitor's IP address for the view log: views can be
 * counted without storing who looked, and hashes from different days cannot be linked.
 */
export function visitorHash(value: string | null): string | null {
  if (!value) return null;
  const salt = process.env.VERIFY_HASH_SALT ?? "esg-crm-local";
  const day = new Date().toISOString().slice(0, 10);
  return createHash("sha256").update(`${salt}:${day}:${value}`).digest("hex").slice(0, 32);
}

export interface ShareablePassport {
  id: string;
  year: number;
  version: number;
  verifyCode: string;
  validUntil: string;
}

/** The company's ESG Passports that can still be shared: issued and not expired. */
export async function shareablePassports(
  supabase: Supabase,
  org: string,
  today: string,
): Promise<ShareablePassport[]> {
  const { data } = await supabase
    .from("reports")
    .select("id, period_from, version, verify_code, valid_until")
    .eq("organization_id", org)
    .eq("kind", "esg_passport")
    .eq("status", "issued")
    .gte("valid_until", today)
    .order("period_from", { ascending: false })
    .order("version", { ascending: false })
    .limit(50);
  return (data ?? []).map((r) => ({
    id: r.id as string,
    year: Number(String(r.period_from).slice(0, 4)),
    version: r.version as number,
    verifyCode: r.verify_code as string,
    validUntil: r.valid_until as string,
  }));
}
