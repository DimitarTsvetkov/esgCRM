// The VSME Basic report: what must be true before issuing it, and its snapshot. Pure, so it can
// be tested without a database.
import {
  sectionProgress,
  stateOf,
  VS_2026,
  type AnswerStatus,
  type AnswerValue,
} from "@esg/catalogue";
import type { PassportSnapshot, VsmeSnapshot } from "@esg/pdf";

export interface VsmeAnswer {
  status: AnswerStatus;
  value: AnswerValue | null;
  reason: string | null;
}

export interface VsmeOrg {
  legal_name: string;
  eik: string | null;
  nace_code: string | null;
  country: string;
}

export type VsmePreflightKey = "eik" | "questionnaire";
export interface VsmePreflight {
  key: VsmePreflightKey;
  ok: boolean;
}

/** Sections with required datapoints still open, in catalogue order. */
export function openSections(
  answers: ReadonlyMap<string, VsmeAnswer>,
  small: boolean,
): Array<{ code: string; done: number; required: number }> {
  return VS_2026.sections
    .map((s) => ({ code: s.code, ...sectionProgress(s, answers, { small }) }))
    .filter((p) => p.done < p.required)
    .map(({ code, done, required }) => ({ code, done, required }));
}

/**
 * A VSME report states every required disclosure: each one answered, marked not applicable or
 * omitted with a reason (Annex I para 22). Optional ones may stay empty.
 */
export function vsmePreflight(
  org: VsmeOrg,
  answers: ReadonlyMap<string, VsmeAnswer>,
  small: boolean,
): VsmePreflight[] {
  return [
    { key: "eik", ok: Boolean(org.eik?.trim()) },
    { key: "questionnaire", ok: openSections(answers, small).length === 0 },
  ];
}

export function buildVsmeSnapshot(input: {
  org: VsmeOrg;
  year: number;
  answers: ReadonlyMap<string, VsmeAnswer>;
  small: boolean;
  /** The year's latest calculation, as frozen for a passport (totals and sources), or null. */
  calculation: Pick<PassportSnapshot, "calculation" | "totals"> | null;
  issue: { verifyCode: string; version: number; issuedAt: Date; validUntil: string };
}): VsmeSnapshot {
  const { org, year, answers, small, calculation, issue } = input;
  return {
    schema: 1,
    kind: "vsme_basic",
    catalogue: { id: VS_2026.id, version: VS_2026.version },
    company: {
      legalName: org.legal_name,
      eik: org.eik,
      naceCode: org.nace_code,
      country: org.country,
    },
    period: { from: `${year}-01-01`, to: `${year}-12-31` },
    small,
    datapoints: VS_2026.sections.flatMap((section) =>
      section.datapoints.map((dp) => {
        const a = answers.get(dp.code);
        const state = stateOf(a);
        const closed = state === "not_applicable" || state === "omitted";
        return {
          code: dp.code,
          state,
          value: closed ? null : (a?.value ?? null),
          reason: closed ? (a?.reason ?? null) : null,
        };
      }),
    ),
    sections: VS_2026.sections.map((s) => {
      const p = sectionProgress(s, answers, { small });
      return { code: s.code, done: p.done, required: p.required };
    }),
    footprint: calculation
      ? {
          runId: calculation.calculation.runId,
          engineVersion: calculation.calculation.engineVersion,
          calculatedAt: calculation.calculation.calculatedAt,
          factorSets: calculation.calculation.factorSets,
        }
      : null,
    totals: calculation ? calculation.totals : null,
    issue: {
      verifyCode: issue.verifyCode,
      version: issue.version,
      issuedAt: issue.issuedAt.toISOString(),
      validUntil: issue.validUntil,
    },
  };
}
