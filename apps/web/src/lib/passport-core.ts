// Builds the ESG Passport snapshot from a calculation (pure, so it can be tested without a
// database). Everything the PDF and the verify page show must be in here.
import { Decimal } from "@esg/calc";
import {
  BG_VAT_CITATION,
  BG_VAT_TABLE_ID,
  getCategory,
  getFactorSet,
  HICP_2026_02,
} from "@esg/factors";
import bg from "@esg/i18n/messages/bg.json";
import en from "@esg/i18n/messages/en.json";
import type {
  PassportSnapshot,
  SnapshotCategory,
  SnapshotEsg,
  SnapshotPlan,
  SnapshotFactorSet,
  SnapshotScore,
} from "@esg/pdf";
import type { Dashboard } from "./dashboard";

/** Largest categories printed by name; the rest are one "Other" row. */
export const PASSPORT_CATEGORIES = 4;
/** At most this share of spending may be left out of the figures when issuing. */
export const MAX_NOT_COUNTED_SHARE = 0.05;

export interface PassportOrg {
  legal_name: string;
  eik: string | null;
  nace_code: string | null;
  country: string;
  employees_fte: string | number | null;
  headcount: number | null;
  revenue_eur: string | number | null;
}

export type PreflightKey = "calculation" | "eik" | "coverage";
export interface PreflightCheck {
  key: PreflightKey;
  ok: boolean;
}

/** What must be true before a passport can be issued. */
export function preflight(dashboard: Dashboard | null, org: PassportOrg): PreflightCheck[] {
  const c = dashboard?.summary.completeness;
  const spend = c ? c.countedEur + c.notCountedEur : 0;
  return [
    { key: "calculation", ok: Boolean(dashboard) },
    { key: "eik", ok: Boolean(org.eik?.trim()) },
    {
      key: "coverage",
      ok: Boolean(c) && (spend === 0 || c!.notCountedEur / spend <= MAX_NOT_COUNTED_SHARE),
    },
  ];
}

const kg = (n: number) => new Decimal(n).toFixed(3);

function factorSetInfo(ref: { id: string; version: number }): SnapshotFactorSet {
  const set = getFactorSet(ref.id);
  if (set) {
    return {
      id: ref.id,
      version: ref.version,
      name: set.meta.name,
      source: set.meta.source,
      year: set.meta.year,
    };
  }
  if (ref.id === HICP_2026_02.id) {
    const years = Object.keys(HICP_2026_02.values.BG).map(Number);
    return {
      id: ref.id,
      version: ref.version,
      name: HICP_2026_02.citation.title,
      source: HICP_2026_02.citation.publisher,
      year: Math.max(...years),
    };
  }
  if (ref.id === BG_VAT_TABLE_ID) {
    return {
      id: ref.id,
      version: ref.version,
      name: BG_VAT_CITATION.title,
      source: BG_VAT_CITATION.publisher,
      year: 2025,
    };
  }
  return { id: ref.id, version: ref.version, name: ref.id, source: "", year: 0 };
}

export function buildPassportSnapshot(
  dashboard: Dashboard,
  org: PassportOrg,
  issue: { verifyCode: string; version: number; issuedAt: Date; validUntil: string },
  /** ESG score and questionnaire highlights of the same year (schema 2). */
  esg?: { score: SnapshotScore | null; highlights: SnapshotEsg; plan?: SnapshotPlan | null },
): PassportSnapshot {
  const { run, previous, summary, intensity } = dashboard;
  const named = summary.categories.filter((c) => c.code !== null);
  const head =
    named.length <= PASSPORT_CATEGORIES + 1 && !summary.categories.some((c) => c.code === null)
      ? named
      : named.slice(0, PASSPORT_CATEGORIES);
  const rest = summary.categories.filter((c) => !head.includes(c));
  const topCategories: SnapshotCategory[] = head.map((c) => {
    const cat = getCategory(c.code!);
    return {
      code: c.code,
      nameBg: cat?.nameBg ?? c.code!,
      nameEn: cat?.nameEn ?? c.code!,
      scope: c.scope,
      kg: kg(c.kg),
    };
  });
  if (rest.length > 0) {
    topCategories.push({
      code: null,
      nameBg: bg.passport.categories.other,
      nameEn: en.passport.categories.other,
      scope: null,
      kg: kg(rest.reduce((a, c) => a + c.kg, 0)),
    });
  }
  const employees = Number(org.employees_fte ?? 0) || Number(org.headcount ?? 0) || null;
  const revenue = Number(org.revenue_eur ?? 0) || null;
  return {
    schema: esg ? 2 : 1,
    kind: "esg_passport",
    company: {
      legalName: org.legal_name,
      eik: org.eik,
      naceCode: org.nace_code,
      country: org.country,
      employees: employees === null ? null : String(employees),
      revenueEur: revenue === null ? null : new Decimal(revenue).toFixed(2),
    },
    period: { from: `${run.year}-01-01`, to: `${run.year}-12-31` },
    calculation: {
      runId: run.id,
      engineVersion: run.engineVersion,
      calculatedAt: new Date(run.createdAt).toISOString(),
      factorSets: [...run.factorSets].sort((a, b) => a.id.localeCompare(b.id)).map(factorSetInfo),
    },
    totals: {
      scope1Kg: kg(run.scope1),
      scope2LocationKg: kg(run.scope2Location),
      scope2MarketKg: kg(run.scope2Market),
      scope3Kg: kg(run.scope3),
      totalKg: kg(run.total),
    },
    previous: previous ? { year: previous.year, totalKg: kg(previous.total) } : null,
    intensity: {
      perEmployeeKg: intensity.perEmployee === null ? null : kg(intensity.perEmployee),
      perMillionEurKg: intensity.perMillionEur === null ? null : kg(intensity.perMillionEur),
    },
    electricityKwh: summary.electricityKwh === null ? null : kg(summary.electricityKwh),
    topCategories,
    quality: { activityKg: kg(summary.quality.activityKg), spendKg: kg(summary.quality.spendKg) },
    completeness: {
      counted: summary.completeness.counted,
      notCounted: summary.completeness.notCounted,
      notCountedEur: new Decimal(summary.completeness.notCountedEur).toFixed(2),
    },
    issue: {
      verifyCode: issue.verifyCode,
      version: issue.version,
      issuedAt: issue.issuedAt.toISOString(),
      validUntil: issue.validUntil,
    },
    ...(esg ? { score: esg.score, esg: esg.highlights } : {}),
    ...(esg?.plan ? { plan: esg.plan } : {}),
  };
}
