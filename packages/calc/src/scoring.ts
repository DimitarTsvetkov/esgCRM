// ESG score v1 and data completeness (esg-scoring skill). Pure and deterministic: no AI, no I/O.
//
// - Every point comes from a rule; the breakdown lists each rule with points earned and possible.
// - Since score-v3 (step 2.11) missing data earns no points: a rule without an answer counts as
//   not earned in the score, so a company with little data can't get a high score. The score on
//   answered rules alone is still given (answeredTotal) to show how the answers look so far.
//   Not applicable rules, and rules for features not built yet ("later"), count for nothing.
// - It is an ESG score, not a rating, credit score or certification.
import {
  isRequired,
  VS_2026,
  type AnswerStatus,
  type AnswerValue,
  type TableRow,
} from "@esg/catalogue";
import Decimal from "decimal.js";

/**
 * v2 (step 2.7): E6 reduction target and E7 actions under way are scored.
 * v3 (step 2.11): missing data counts as not earned (before, it was left out of the score).
 */
export const METHODOLOGY_VERSION = "score-v3";

export type Pillar = "E" | "S" | "G";
export const PILLAR_WEIGHTS: Readonly<Record<Pillar, number>> = { E: 0.45, S: 0.35, G: 0.2 };

export type Band = "A" | "B" | "C" | "D" | "E";
/** Lower bound of each band (A ≥ 80 · B 65–79 · C 50–64 · D 35–49 · E < 35). */
export const BANDS: ReadonlyArray<{ band: Band; min: number }> = [
  { band: "A", min: 80 },
  { band: "B", min: 65 },
  { band: "C", min: 50 },
  { band: "D", min: 35 },
  { band: "E", min: 0 },
];

/** Below this completeness the score is shown as preliminary. */
export const PRELIMINARY_BELOW = 50;

export interface ScoreAnswer {
  status: AnswerStatus;
  value: AnswerValue | null;
}

export interface ScoreInput {
  answers: ReadonlyMap<string, ScoreAnswer>;
  /** The latest footprint calculation for the year, or null when there is none. */
  run: { scope3Kg: string; totalKg: string; activityKg: string } | null;
  /** 10 or fewer employees (Annex I relief for B3, B6, B7). */
  small: boolean;
  /**
   * The action plan: whether the company has an active reduction target, and how many of its
   * actions are under way or done. Absent before the plan feature (rules count as "later").
   */
  plan?: { hasTarget: boolean; activeActions: number };
}

/** Actions under way or done that earn the full E7 points. */
export const ACTIONS_FULL = 2;

export type RuleState =
  "earned" | "partial" | "not_earned" | "not_applicable" | "missing" | "later";

export interface RuleResult {
  id: string;
  pillar: Pillar;
  points: number;
  earned: number;
  state: RuleState;
  /** Questionnaire section (B1–B11) or "plan" (the action plan) to go to for this rule. */
  section: string | null;
}

export interface Rule {
  id: string;
  pillar: Pillar;
  points: number;
  section: string | null;
  /** Rough effort to earn the points: 1 easy (write a policy) to 3 hard (change operations). */
  effort: 1 | 2 | 3;
  evaluate: (input: ScoreInput) => { state: RuleState; earned?: number };
}

// ── Helpers that read answers ─────────────────────────────────────────────────

const answered = (a: ScoreAnswer | undefined) =>
  a?.status === "complete" || a?.status === "not_applicable";
const str = (a: ScoreAnswer | undefined) => (typeof a?.value === "string" ? a.value : null);
const rows = (a: ScoreAnswer | undefined): TableRow[] => (Array.isArray(a?.value) ? a.value : []);
const row = (a: ScoreAnswer | undefined, key: string) => rows(a).find((r) => r._row === key);

/** True when a B2 topic row has the given box ticked. B2 must have been saved. */
function b2(input: ScoreInput, topics: string[], column: string): RuleResultState {
  const a = input.answers.get("B2.topics");
  if (!answered(a)) return { state: "missing" };
  const yes = topics.some((t) => row(a, t)?.[column] === true);
  return { state: yes ? "earned" : "not_earned" };
}
type RuleResultState = { state: RuleState; earned?: number };

function linear(value: Decimal, full: Decimal, points: number): number {
  if (value.lessThanOrEqualTo(0)) return 0;
  if (value.greaterThanOrEqualTo(full)) return points;
  return value.dividedBy(full).times(points).toDecimalPlaces(1).toNumber();
}

const later = (): RuleResultState => ({ state: "later" });

// ── The rules (v1) ───────────────────────────────────────────────────────────

export const RULES: readonly Rule[] = [
  // Environment (45%)
  {
    id: "E1",
    pillar: "E",
    points: 10,
    section: "B3",
    effort: 1,
    evaluate: ({ answers }) => {
      const s1 = answers.get("B3.scope1_t");
      const s2 = answers.get("B3.scope2_location_t");
      if (!s1 && !s2) return { state: "missing" };
      return {
        state: s1?.status === "complete" && s2?.status === "complete" ? "earned" : "not_earned",
      };
    },
  },
  {
    id: "E2",
    pillar: "E",
    points: 5,
    section: null,
    effort: 2,
    evaluate: ({ run }) => {
      if (!run) return { state: "missing" };
      return { state: new Decimal(run.scope3Kg).greaterThan(0) ? "earned" : "not_earned" };
    },
  },
  {
    id: "E3",
    pillar: "E",
    points: 10,
    section: null,
    effort: 2,
    evaluate: ({ run }) => {
      if (!run) return { state: "missing" };
      const total = new Decimal(run.totalKg);
      if (total.lessThanOrEqualTo(0)) return { state: "not_applicable" };
      const share = new Decimal(run.activityKg).dividedBy(total);
      return { state: share.greaterThanOrEqualTo(0.5) ? "earned" : "not_earned" };
    },
  },
  {
    id: "E4",
    pillar: "E",
    points: 15,
    section: "B3",
    effort: 2,
    evaluate: ({ answers }) => {
      const a = answers.get("B3.energy");
      if (!answered(a)) return { state: "missing" };
      const el = row(a, "electricity");
      const total = new Decimal(String(el?.total_mwh ?? "0"));
      if (total.lessThanOrEqualTo(0)) return { state: "not_applicable" };
      const renewable = new Decimal(String(el?.renewable_mwh || "0"));
      const earned = linear(renewable.dividedBy(total), new Decimal(1), 15);
      return { state: earned >= 15 ? "earned" : earned > 0 ? "partial" : "not_earned", earned };
    },
  },
  { id: "E5", pillar: "E", points: 25, section: null, effort: 3, evaluate: later },
  {
    id: "E6",
    pillar: "E",
    points: 10,
    section: "plan",
    effort: 1,
    // A target needs a calculated base year, so without a footprint the data is missing.
    evaluate: (input) =>
      !input.plan
        ? later()
        : input.plan.hasTarget
          ? { state: "earned" }
          : { state: input.run ? "not_earned" : "missing" },
  },
  {
    id: "E7",
    pillar: "E",
    points: 10,
    section: "plan",
    effort: 2,
    evaluate: (input) => {
      if (!input.plan) return later();
      if (input.plan.activeActions === 0 && !input.run) return { state: "missing" };
      const n = Math.min(input.plan.activeActions, ACTIONS_FULL);
      const earned = (n / ACTIONS_FULL) * 10;
      return { state: n === 0 ? "not_earned" : n >= ACTIONS_FULL ? "earned" : "partial", earned };
    },
  },
  {
    id: "E8",
    pillar: "E",
    points: 10,
    section: "B2",
    effort: 1,
    evaluate: (input) =>
      b2(input, ["climate", "pollution", "water", "biodiversity", "circular"], "policy"),
  },
  {
    id: "E9",
    pillar: "E",
    points: 5,
    section: "B1",
    effort: 3,
    evaluate: ({ answers }) => {
      const a = answers.get("B1.certifications");
      if (!answered(a)) return { state: "missing" };
      const yes = rows(a).some((r) => /14001|50001|emas/i.test(String(r.name ?? "")));
      return { state: yes ? "earned" : "not_earned" };
    },
  },
  // Social (35%)
  {
    id: "S1",
    pillar: "S",
    points: 15,
    section: "B2",
    effort: 1,
    evaluate: (input) => b2(input, ["workforce"], "policy"),
  },
  { id: "S2", pillar: "S", points: 20, section: null, effort: 3, evaluate: later },
  {
    id: "S3",
    pillar: "S",
    points: 15,
    section: "B10",
    effort: 2,
    evaluate: ({ answers }) => {
      const v = str(answers.get("B10.training_hours"));
      if (v === null) return { state: "missing" };
      const earned = linear(new Decimal(v), new Decimal(TRAINING_HOURS_FULL), 15);
      return { state: earned >= 15 ? "earned" : earned > 0 ? "partial" : "not_earned", earned };
    },
  },
  {
    id: "S4",
    pillar: "S",
    points: 10,
    section: "B10",
    effort: 2,
    evaluate: ({ answers }) => {
      const a = answers.get("B10.gender_pay_gap_pct");
      if (!a) return { state: "missing" };
      if (a.status === "not_applicable") return { state: "not_applicable" };
      return { state: a.status === "complete" ? "earned" : "not_earned" };
    },
  },
  {
    id: "S5",
    pillar: "S",
    points: 10,
    section: "B10",
    effort: 2,
    evaluate: ({ answers }) => {
      const v = str(answers.get("B10.collective_bargaining_pct"));
      if (v === null) return { state: "missing" };
      return { state: new Decimal(v).greaterThan(0) ? "earned" : "not_earned" };
    },
  },
  {
    id: "S6",
    pillar: "S",
    points: 15,
    section: "B10",
    effort: 2,
    evaluate: ({ answers }) => {
      const v = str(answers.get("B10.min_wage"));
      if (v === null) return { state: "missing" };
      return { state: v === "yes" ? "earned" : "not_earned" };
    },
  },
  {
    id: "S7",
    pillar: "S",
    points: 15,
    section: "B2",
    effort: 1,
    evaluate: (input) => b2(input, ["communities", "consumers"], "policy"),
  },
  // Governance (20%)
  {
    id: "G1",
    pillar: "G",
    points: 25,
    section: "B2",
    effort: 1,
    evaluate: (input) => b2(input, ["conduct"], "policy"),
  },
  {
    id: "G2",
    pillar: "G",
    points: 25,
    section: "B11",
    effort: 3,
    evaluate: ({ answers }) => {
      const c = answers.get("B11.convictions");
      const f = answers.get("B11.fines_eur");
      if (!answered(c) || !answered(f)) return { state: "missing" };
      const none = (a: ScoreAnswer | undefined) =>
        a?.status === "not_applicable" || new Decimal(str(a) ?? "0").isZero();
      return { state: none(c) && none(f) ? "earned" : "not_earned" };
    },
  },
  {
    id: "G3",
    pillar: "G",
    points: 20,
    section: "B2",
    effort: 1,
    evaluate: (input) => b2(input, ["conduct"], "practice"),
  },
  { id: "G4", pillar: "G", points: 15, section: null, effort: 1, evaluate: later },
  { id: "G5", pillar: "G", points: 15, section: null, effort: 1, evaluate: later },
];

/** Average annual training hours per employee that earn full points (v1 assumption). */
export const TRAINING_HOURS_FULL = 20;

// ── Score ────────────────────────────────────────────────────────────────────

export interface PillarScore {
  pillar: Pillar;
  earned: number;
  possible: number;
  /** 0–100, or null when no rule of the pillar could be scored. */
  score: number | null;
}

export interface ScoreResult {
  methodologyVersion: string;
  /** 0–100 with missing data counted as not earned; null when nothing could be scored yet. */
  total: number | null;
  /** 0–100 over answered rules only (the v2 way); null when nothing could be scored yet. */
  answeredTotal: number | null;
  band: Band | null;
  pillars: Record<Pillar, PillarScore>;
  rules: RuleResult[];
  completeness: Completeness;
  preliminary: boolean;
  improvements: Improvement[];
}

export function bandFor(total: number): Band {
  return BANDS.find((b) => total >= b.min)!.band;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export function scoreOf(input: ScoreInput): ScoreResult {
  const rules: RuleResult[] = RULES.map((rule) => {
    const r = rule.evaluate(input);
    const earned = r.state === "earned" ? rule.points : r.state === "partial" ? (r.earned ?? 0) : 0;
    return {
      id: rule.id,
      pillar: rule.pillar,
      points: rule.points,
      earned,
      state: r.state,
      section: rule.section,
    };
  });
  const counted = (r: RuleResult) =>
    r.state === "earned" || r.state === "partial" || r.state === "not_earned";
  // Missing data is part of what the company could have shown, so it counts as possible points.
  const inScore = (r: RuleResult) => counted(r) || r.state === "missing";

  const pillars = {} as Record<Pillar, PillarScore>;
  const answered = {} as Record<Pillar, number | null>;
  for (const pillar of ["E", "S", "G"] as const) {
    const own = rules.filter((r) => r.pillar === pillar);
    const possible = own.filter(inScore).reduce((n, r) => n + r.points, 0);
    const answeredPossible = own.filter(counted).reduce((n, r) => n + r.points, 0);
    const earned = round1(own.filter(counted).reduce((n, r) => n + r.earned, 0));
    pillars[pillar] = {
      pillar,
      earned,
      possible,
      score: possible > 0 ? Math.round((earned / possible) * 100) : null,
    };
    answered[pillar] = answeredPossible > 0 ? Math.round((earned / answeredPossible) * 100) : null;
  }

  // Pillars without any rule in the score drop out; the others' weights are rescaled to 100%.
  const weighted = (scores: Record<Pillar, number | null>) => {
    const present = (["E", "S", "G"] as const).filter((p) => scores[p] !== null);
    const weight = present.reduce((n, p) => n + PILLAR_WEIGHTS[p], 0);
    return present.length > 0
      ? Math.round(present.reduce((n, p) => n + scores[p]! * PILLAR_WEIGHTS[p], 0) / weight)
      : null;
  };
  // Nothing answered at all: there is no score yet (not a score of 0).
  const anyAnswer = rules.some(counted);
  const total = anyAnswer
    ? weighted({ E: pillars.E.score, S: pillars.S.score, G: pillars.G.score })
    : null;
  const answeredTotal = anyAnswer ? weighted(answered) : null;

  const completeness = completenessOf(input.answers, { small: input.small });
  return {
    methodologyVersion: METHODOLOGY_VERSION,
    total,
    answeredTotal,
    band: total === null ? null : bandFor(total),
    pillars,
    rules,
    completeness,
    preliminary: completeness.percent < PRELIMINARY_BELOW,
    improvements: improvementsFor(rules),
  };
}

// ── How to improve ───────────────────────────────────────────────────────────

export interface Improvement {
  ruleId: string;
  /** Points the overall score could gain (0–100 scale), before rescaling for missing pillars. */
  gain: number;
  section: string | null;
}

/** Top 5 rules with unearned points, ranked by (points × pillar weight) / effort. */
export function improvementsFor(results: readonly RuleResult[]): Improvement[] {
  const byId = new Map(RULES.map((r) => [r.id, r]));
  return results
    .filter((r) => r.state === "not_earned" || r.state === "partial" || r.state === "missing")
    .map((r) => {
      const rule = byId.get(r.id)!;
      const pillarPossible = RULES.filter((x) => x.pillar === r.pillar).reduce(
        (n, x) => n + x.points,
        0,
      );
      const gain = round1(
        ((r.points - r.earned) / pillarPossible) * 100 * PILLAR_WEIGHTS[r.pillar],
      );
      return { ruleId: r.id, gain, section: r.section, rank: gain / rule.effort };
    })
    .sort((a, b) => b.rank - a.rank || a.ruleId.localeCompare(b.ruleId))
    .slice(0, 5)
    .map(({ ruleId, gain, section }) => ({ ruleId, gain, section }));
}

// ── Completeness ─────────────────────────────────────────────────────────────

export interface Completeness {
  /** 0–100, rounded down so 100 means everything required is there. */
  percent: number;
  sections: Array<{ code: string; done: number; required: number; percent: number | null }>;
}

/** B3 datapoints count double: emissions and energy are what banks and buyers ask for first. */
const weightOf = (code: string) => (code.startsWith("B3.") ? 2 : 1);

/**
 * Σ weight(required datapoints answered or not applicable) / Σ weight(required datapoints).
 * Omitted datapoints (para 22) are allowed in the report but give no data, so they do not count.
 */
export function completenessOf(
  answers: ReadonlyMap<string, { status: AnswerStatus }>,
  opts: { small: boolean },
): Completeness {
  let done = 0;
  let required = 0;
  const sections = VS_2026.sections.map((section) => {
    let d = 0;
    let r = 0;
    for (const dp of section.datapoints) {
      if (!isRequired(dp, opts)) continue;
      const w = weightOf(dp.code);
      r += w;
      const status = answers.get(dp.code)?.status;
      if (status === "complete" || status === "not_applicable") d += w;
    }
    done += d;
    required += r;
    return {
      code: section.code,
      done: d,
      required: r,
      percent: r ? Math.floor((d / r) * 100) : null,
    };
  });
  return { percent: required ? Math.floor((done / required) * 100) : 100, sections };
}
