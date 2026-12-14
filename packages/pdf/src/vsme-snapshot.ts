// The VSME Basic report snapshot: every datapoint of the Basic Module as the company answered
// it, frozen at issue time. The PDF and the Excel file are both made from this alone.
import type { AnswerValue, DatapointState } from "@esg/catalogue";
import type { SnapshotFactorSet } from "./snapshot";

export const VSME_SNAPSHOT_SCHEMA = 1;

export interface VsmeDatapoint {
  code: string;
  state: DatapointState;
  value: AnswerValue | null;
  /** Why it does not apply or was omitted (Annex I para 22). */
  reason: string | null;
}

export interface VsmeSectionProgress {
  code: string;
  done: number;
  required: number;
}

export interface VsmeSnapshot {
  schema: typeof VSME_SNAPSHOT_SCHEMA;
  kind: "vsme_basic";
  /** Questions and labels come from this catalogue version; codes never change within it. */
  catalogue: { id: string; version: number };
  company: {
    legalName: string;
    eik: string | null;
    naceCode: string | null;
    country: string;
  };
  period: { from: string; to: string };
  /** 10 or fewer employees: B3, B6 and B7 are voluntary (Annex I). */
  small: boolean;
  /** Every datapoint of the catalogue, in catalogue order. */
  datapoints: VsmeDatapoint[];
  sections: VsmeSectionProgress[];
  /** The year's footprint calculation, when there is one (annex to B3). */
  footprint: {
    runId: string;
    engineVersion: string;
    calculatedAt: string;
    factorSets: SnapshotFactorSet[];
  } | null;
  /** Totals of that calculation, in kg CO2e with three decimals; null without one. */
  totals: {
    scope1Kg: string;
    scope2LocationKg: string;
    scope2MarketKg: string;
    scope3Kg: string;
    totalKg: string;
  } | null;
  issue: { verifyCode: string; version: number; issuedAt: string; validUntil: string };
}
