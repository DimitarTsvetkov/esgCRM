// The ESG Passport snapshot: everything the PDF and the verify page show, frozen at issue time.
// Decimals are strings so the JSON (and its hash) never changes because of float formatting.
import { createHash, randomBytes } from "node:crypto";
import { canonicalJson } from "@esg/factors";

/**
 * Passport snapshot version. 1: carbon only. 2: adds the ESG score and E/S/G highlights from
 * the questionnaire. Old snapshots stay valid and print as they were issued.
 */
export const SNAPSHOT_SCHEMA = 2;

export interface SnapshotCategory {
  /** null for "Other". */
  code: string | null;
  nameBg: string;
  nameEn: string;
  scope: 1 | 2 | 3 | null;
  kg: string;
}

export interface SnapshotFactorSet {
  id: string;
  version: number;
  name: string;
  source: string;
  year: number;
}

export type ScoreBand = "A" | "B" | "C" | "D" | "E";

/** The ESG score of the same year, frozen at issue time. */
export interface SnapshotScore {
  methodologyVersion: string;
  total: number | null;
  band: ScoreBand | null;
  pillars: { E: number | null; S: number | null; G: number | null };
  /** Questionnaire completeness, 0–100. */
  completenessPercent: number;
  /** Below 50 % completeness: printed as "not shown yet", never as a band. */
  preliminary: boolean;
}

/** How a fact's value is printed. Values are decimal strings ("yes"/"no" for yesno). */
export type FactFormat = "number" | "percent" | "mwh" | "m3" | "t" | "h" | "eur" | "yesno";

export interface SnapshotFact {
  /** Label key under passport.esg.facts. */
  key: string;
  value: string;
  format: FactFormat;
}

/** Highlights of the questionnaire answers, by pillar. Only answered datapoints appear. */
export interface SnapshotEsg {
  environment: SnapshotFact[];
  social: SnapshotFact[];
  governance: SnapshotFact[];
  /** B2 topics (row keys) with a written policy. */
  policies: Array<{ topic: string; public: boolean }>;
  /** B1 sustainability certifications or labels the company holds. */
  certifications: Array<{ name: string; issuer: string | null; date: string | null }>;
}

/** The reduction plan at issue time (passport schema 2, optional). */
export interface SnapshotPlan {
  /** Active reduction targets. Scope 2 is location-based. */
  targets: Array<{
    scope: "s12" | "s123";
    baseYear: number;
    baseKg: string;
    targetYear: number;
    reductionPct: string;
  }>;
  /** Completed actions, newest first (at most 8). Library actions print the library title. */
  done: Array<{
    libraryKey: string | null;
    title: string;
    completedAt: string;
    estKg: string | null;
  }>;
  /** Number of actions in progress. */
  inProgress: number;
}

export interface PassportSnapshot {
  schema: 1 | 2;
  kind: "esg_passport";
  company: {
    legalName: string;
    eik: string | null;
    naceCode: string | null;
    country: string;
    employees: string | null;
    revenueEur: string | null;
  };
  period: { from: string; to: string };
  calculation: {
    runId: string;
    engineVersion: string;
    calculatedAt: string;
    factorSets: SnapshotFactorSet[];
  };
  totals: {
    scope1Kg: string;
    scope2LocationKg: string;
    scope2MarketKg: string;
    scope3Kg: string;
    totalKg: string;
  };
  previous: { year: number; totalKg: string } | null;
  intensity: { perEmployeeKg: string | null; perMillionEurKg: string | null };
  /** Electricity bought, from measured quantities only. */
  electricityKwh: string | null;
  topCategories: SnapshotCategory[];
  quality: { activityKg: string; spendKg: string };
  completeness: { counted: number; notCounted: number; notCountedEur: string };
  issue: { verifyCode: string; version: number; issuedAt: string; validUntil: string };
  /** Schema 2 and later. */
  score?: SnapshotScore | null;
  /** Schema 2 and later. */
  esg?: SnapshotEsg;
  /** Schema 2, from step 2.7. Absent when the company has no target and no actions. */
  plan?: SnapshotPlan;
}

/** Same input, same hash: keys are sorted and decimals are strings. */
export function snapshotHash(snapshot: object): string {
  return createHash("sha256").update(canonicalJson(snapshot), "utf8").digest("hex");
}

// Crockford base32: no I, L, O or U, so a code read aloud or typed from paper is unambiguous.
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const CODE_LENGTH = 12;

/** A random 12-character verification code (60 bits), shown as XXXX-XXXX-XXXX. */
export function generateVerifyCode(random: (n: number) => Uint8Array = randomBytes): string {
  const bytes = random(CODE_LENGTH);
  let raw = "";
  for (let i = 0; i < CODE_LENGTH; i += 1) raw += ALPHABET[bytes[i]! & 31];
  return formatVerifyCode(raw)!;
}

/**
 * Reads a code the way a person might type it: any case, with or without dashes or spaces,
 * O for 0 and I or L for 1. Returns the canonical XXXX-XXXX-XXXX form, or null.
 */
export function formatVerifyCode(input: string): string | null {
  const raw = input.toUpperCase().replace(/[\s-]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
  if (raw.length !== CODE_LENGTH || [...raw].some((c) => !ALPHABET.includes(c))) return null;
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8)}`;
}

/** Issue date plus 12 months, as YYYY-MM-DD. */
export function validUntil(issuedAt: Date): string {
  const d = new Date(
    Date.UTC(issuedAt.getUTCFullYear() + 1, issuedAt.getUTCMonth(), issuedAt.getUTCDate()),
  );
  return d.toISOString().slice(0, 10);
}
