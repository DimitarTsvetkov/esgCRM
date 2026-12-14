import "server-only";
import {
  accidentRate,
  isSmallUndertaking,
  type AnswerStatus,
  type AnswerValue,
  type TableRow,
} from "@esg/catalogue";
import { energyOf } from "@esg/factors";
import { Decimal } from "@esg/calc";
import { loadActivities } from "./footprint";
import { createClient } from "./supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export interface Answer {
  status: AnswerStatus;
  value: AnswerValue | null;
  reason: string | null;
  updatedAt: string;
}

/** The questionnaire works per calendar year. Default: the profile's year, else last year. */
export function questionnaireYear(
  requested: string | undefined,
  profileYear: number | null,
): {
  year: number;
  years: number[];
} {
  const thisYear = new Date().getFullYear();
  const fallback = profileYear ?? thisYear - 1;
  const n = Number(requested);
  const year = Number.isInteger(n) && n >= 2015 && n <= thisYear ? n : fallback;
  const years = Array.from(new Set([thisYear, thisYear - 1, thisYear - 2, fallback, year])).sort(
    (a, b) => b - a,
  );
  return { year, years };
}

export async function loadAnswers(
  supabase: Supabase,
  org: string,
  year: number,
): Promise<Map<string, Answer>> {
  const { data, error } = await supabase
    .from("questionnaire_answers")
    .select("datapoint_code, value, status, reason, updated_at")
    .eq("organization_id", org)
    .eq("catalogue_id", "vs-2026")
    .eq("reporting_year", year);
  if (error) throw error;
  return new Map(
    (data ?? []).map((r) => [
      r.datapoint_code as string,
      {
        status: r.status as AnswerStatus,
        value: (r.value ?? null) as AnswerValue | null,
        reason: (r.reason ?? null) as string | null,
        updatedAt: r.updated_at as string,
      },
    ]),
  );
}

export interface OrgFacts {
  reportingYear: number | null;
  employees: string | null;
}

export async function loadOrgFacts(supabase: Supabase, org: string): Promise<OrgFacts> {
  const { data } = await supabase
    .from("organizations")
    .select("reporting_year, headcount, employees_fte")
    .eq("id", org)
    .single();
  const employees = data?.headcount ?? data?.employees_fte ?? null;
  return {
    reportingYear: (data?.reporting_year as number | null) ?? null,
    employees: employees == null ? null : String(employees),
  };
}

/**
 * Annex I relief for undertakings with 10 or fewer employees: the number given in B1 counts,
 * else the company profile.
 */
export function isSmall(answers: ReadonlyMap<string, Answer>, facts: OrgFacts): boolean {
  const b1 = answers.get("B1.employees");
  const employees = typeof b1?.value === "string" ? b1.value : facts.employees;
  return isSmallUndertaking(employees);
}

const t3 = (d: Decimal) => d.toDecimalPlaces(3).toFixed();

/**
 * Suggested values for datapoints with a profile or calc source, keyed by the catalogue's
 * prefill key. Shown next to the field; the company decides whether to use them.
 */
export async function loadSuggestions(
  supabase: Supabase,
  org: string,
  year: number,
  locale: "bg" | "en",
  answers: ReadonlyMap<string, Answer>,
): Promise<Record<string, AnswerValue>> {
  const out: Record<string, AnswerValue> = {};

  const { data: o } = await supabase
    .from("organizations")
    .select(
      "nace_code, revenue_eur, headcount, employees_fte, country, headcount_women, headcount_men",
    )
    .eq("id", org)
    .single();
  if (o?.nace_code) out["profile.nace"] = String(o.nace_code);
  if (o?.revenue_eur != null) out["profile.turnover"] = new Decimal(o.revenue_eur).toFixed();
  const employees = o?.headcount ?? o?.employees_fte;
  if (employees != null) out["profile.employees"] = new Decimal(employees).toFixed();
  if (o?.country) {
    const names = new Intl.DisplayNames([locale === "bg" ? "bg-BG" : "en-GB"], { type: "region" });
    out["profile.country"] = names.of(String(o.country)) ?? String(o.country);
  }
  if (o?.headcount_women != null || o?.headcount_men != null) {
    out["profile.gender"] = [
      { _row: "female", count: String(o?.headcount_women ?? 0) },
      { _row: "male", count: String(o?.headcount_men ?? 0) },
      { _row: "other", count: "0" },
      { _row: "not_reported", count: "0" },
    ];
  }

  const { data: sites } = await supabase
    .from("sites")
    .select("name, address, city")
    .eq("organization_id", org)
    .order("created_at");
  if (sites?.length) {
    out["profile.sites"] = sites.map((s) => {
      const row: TableRow = { name: String(s.name) };
      const address = [s.address, s.city].filter(Boolean).join(", ");
      if (address) row.address = address;
      return row;
    });
  }

  // Emissions: the latest calculation for the calendar year (kg in the database, tonnes here).
  const { data: run } = await supabase
    .from("calculation_runs")
    .select("scope1_kg, scope2_location_kg")
    .eq("organization_id", org)
    .eq("period_from", `${year}-01-01`)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (run) {
    out["calc.scope1"] = t3(new Decimal(run.scope1_kg).dividedBy(1000));
    out["calc.scope2_location"] = t3(new Decimal(run.scope2_location_kg).dividedBy(1000));
  }

  // Energy: measured quantities converted with the energy content of their factor.
  const activities = await loadActivities(supabase, org, year);
  const sums = {
    electricity: { renewable: new Decimal(0), nonrenewable: new Decimal(0) },
    fuels: { renewable: new Decimal(0), nonrenewable: new Decimal(0) },
  };
  let converted = 0;
  for (const a of activities) {
    const e = energyOf(a.category, a.quantity, a.unit, year);
    if (!e) continue;
    converted += 1;
    const bucket = sums[e.kind];
    if (e.renewable) bucket.renewable = bucket.renewable.plus(e.mwh);
    else bucket.nonrenewable = bucket.nonrenewable.plus(e.mwh);
  }
  if (converted > 0) {
    out["calc.energy"] = (["electricity", "fuels"] as const).map((kind) => {
      const s = sums[kind];
      return {
        _row: kind,
        renewable_mwh: t3(s.renewable),
        nonrenewable_mwh: t3(s.nonrenewable),
        total_mwh: t3(s.renewable.plus(s.nonrenewable)),
      };
    });
  }

  const accidents = answers.get("B9.accidents")?.value;
  const hours = answers.get("B9.hours_worked")?.value;
  if (typeof accidents === "string" && typeof hours === "string") {
    const rate = accidentRate(accidents, hours);
    if (rate !== null) out["calc.accident_rate"] = rate;
  }
  return out;
}

export interface EvidenceFile {
  id: string;
  fileName: string;
  sizeBytes: number;
  createdAt: string;
  uploadedBy: string | null;
}

export async function loadEvidence(
  supabase: Supabase,
  org: string,
  year: number,
  section: string,
): Promise<EvidenceFile[]> {
  const { data, error } = await supabase
    .from("evidence_files")
    .select("id, file_name, size_bytes, created_at, uploaded_by")
    .eq("organization_id", org)
    .eq("reporting_year", year)
    .eq("section_code", section)
    .order("created_at");
  if (error) throw error;
  return (data ?? []).map((f) => ({
    id: f.id as string,
    fileName: f.file_name as string,
    sizeBytes: f.size_bytes as number,
    createdAt: f.created_at as string,
    uploadedBy: (f.uploaded_by ?? null) as string | null,
  }));
}

/** Evidence counts per section for the overview. */
export async function evidenceCounts(
  supabase: Supabase,
  org: string,
  year: number,
): Promise<Map<string, number>> {
  const { data } = await supabase
    .from("evidence_files")
    .select("section_code")
    .eq("organization_id", org)
    .eq("reporting_year", year);
  const counts = new Map<string, number>();
  for (const f of data ?? []) {
    const code = f.section_code as string;
    counts.set(code, (counts.get(code) ?? 0) + 1);
  }
  return counts;
}
