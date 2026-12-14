// What a passport (schema 2) shows besides carbon: the ESG score and the main questionnaire
// answers by pillar. Pure, so it can be tested without a database.
import type { AnswerStatus, AnswerValue, TableRow } from "@esg/catalogue";
import { Decimal, type ScoreResult } from "@esg/calc";
import type { FactFormat, SnapshotEsg, SnapshotFact, SnapshotScore } from "@esg/pdf";

export interface EsgAnswer {
  status: AnswerStatus;
  value: AnswerValue | null;
}
type Answers = ReadonlyMap<string, EsgAnswer>;

/** Only complete answers count: drafts may be half-typed, and "not applicable" has no value. */
function scalar(answers: Answers, code: string): string | null {
  const a = answers.get(code);
  return a?.status === "complete" && typeof a.value === "string" && a.value !== "" ? a.value : null;
}
function table(answers: Answers, code: string): TableRow[] {
  const a = answers.get(code);
  return a?.status === "complete" && Array.isArray(a.value) ? a.value : [];
}
const num = (v: unknown) =>
  typeof v === "string" && /^\d+(\.\d+)?$/.test(v) ? new Decimal(v) : null;
const fixed = (d: Decimal, places: number) => d.toDecimalPlaces(places).toFixed();

export function snapshotScore(result: ScoreResult): SnapshotScore {
  return {
    methodologyVersion: result.methodologyVersion,
    total: result.total,
    band: result.band,
    pillars: {
      E: result.pillars.E.score,
      S: result.pillars.S.score,
      G: result.pillars.G.score,
    },
    completenessPercent: result.completeness.percent,
    preliminary: result.preliminary || result.total === null,
  };
}

export function esgHighlights(answers: Answers): SnapshotEsg {
  const fact = (key: string, value: string | null, format: FactFormat): SnapshotFact[] =>
    value === null ? [] : [{ key, value, format }];

  // Environment: energy (B3), water (B6), waste (B7).
  const energy = table(answers, "B3.energy");
  let total = new Decimal(0);
  let renewable = new Decimal(0);
  let energyGiven = false;
  for (const row of energy) {
    const t = num(row.total_mwh);
    if (!t) continue;
    energyGiven = true;
    total = total.plus(t);
    renewable = renewable.plus(num(row.renewable_mwh) ?? 0);
  }
  const hazardous = num(scalar(answers, "B7.waste_hazardous_t"));
  const nonHazardous = num(scalar(answers, "B7.waste_nonhazardous_t"));
  const waste =
    hazardous || nonHazardous ? (hazardous ?? new Decimal(0)).plus(nonHazardous ?? 0) : null;
  const environment = [
    ...fact("energyMwh", energyGiven ? fixed(total, 3) : null, "mwh"),
    ...fact(
      "renewableShare",
      energyGiven && total.greaterThan(0) ? fixed(renewable.dividedBy(total).times(100), 1) : null,
      "percent",
    ),
    ...fact("waterM3", scalar(answers, "B6.withdrawal_m3"), "m3"),
    ...fact("wasteT", waste ? fixed(waste, 3) : null, "t"),
    ...fact("wasteDiverted", scalar(answers, "B7.waste_diverted_pct"), "percent"),
  ];

  // Social: people (B1, B8), safety (B9), pay and training (B10).
  const gender = table(answers, "B8.by_gender");
  let people = new Decimal(0);
  let women = new Decimal(0);
  for (const row of gender) {
    const c = num(row.count);
    if (!c) continue;
    people = people.plus(c);
    if (row._row === "female") women = women.plus(c);
  }
  const social = [
    ...fact("employees", scalar(answers, "B1.employees"), "number"),
    ...fact(
      "womenShare",
      people.greaterThan(0) ? fixed(women.dividedBy(people).times(100), 1) : null,
      "percent",
    ),
    ...fact("accidents", scalar(answers, "B9.accidents"), "number"),
    ...fact("trainingHours", scalar(answers, "B10.training_hours"), "h"),
    ...fact("minimumWage", scalar(answers, "B10.min_wage"), "yesno"),
    ...fact("collectiveBargaining", scalar(answers, "B10.collective_bargaining_pct"), "percent"),
    ...fact("payGap", scalar(answers, "B10.gender_pay_gap_pct"), "percent"),
  ];

  // Governance: policies (B2), corruption (B11). B11 is "if any", so "not applicable" means none.
  const policies = table(answers, "B2.topics")
    .filter((r) => r.policy === true && typeof r._row === "string")
    .map((r) => ({ topic: r._row as string, public: r.public === true }));
  const b11 = answers.get("B11.convictions");
  const convictions = b11?.status === "not_applicable" ? "0" : scalar(answers, "B11.convictions");
  const governance = [
    ...fact(
      "policies",
      answers.get("B2.topics")?.status === "complete" ? String(policies.length) : null,
      "number",
    ),
    ...fact("convictions", convictions, "number"),
    ...fact("finesEur", scalar(answers, "B11.fines_eur"), "eur"),
  ];

  const certifications = table(answers, "B1.certifications")
    .filter((r) => typeof r.name === "string" && r.name !== "")
    .map((r) => ({
      name: r.name as string,
      issuer: typeof r.issuer === "string" && r.issuer ? r.issuer : null,
      date: typeof r.date === "string" && r.date ? r.date : null,
    }));

  return { environment, social, governance, policies, certifications };
}
