import { describe, expect, it } from "vitest";
import {
  bandFor,
  completenessOf,
  RULES,
  scoreOf,
  type ScoreAnswer,
  type ScoreInput,
} from "./scoring";

const done = (value: ScoreAnswer["value"]): ScoreAnswer => ({ status: "complete", value });
const na: ScoreAnswer = { status: "not_applicable", value: null };
const topics = (ticks: Record<string, Record<string, boolean>>) =>
  done(
    [
      "climate",
      "pollution",
      "water",
      "biodiversity",
      "circular",
      "workforce",
      "communities",
      "consumers",
      "conduct",
    ].map((k) => ({
      _row: k,
      practice: false,
      policy: false,
      public: false,
      initiative: false,
      target: false,
      ...ticks[k],
    })),
  );

const input = (
  answers: Record<string, ScoreAnswer>,
  extra: Partial<ScoreInput> = {},
): ScoreInput => ({
  answers: new Map(Object.entries(answers)),
  run: null,
  small: false,
  ...extra,
});

describe("rules", () => {
  it("add up to 100 points per pillar, so the draft weights in the skill hold", () => {
    for (const p of ["E", "S", "G"] as const) {
      expect(RULES.filter((r) => r.pillar === p).reduce((n, r) => n + r.points, 0)).toBe(100);
    }
  });
});

describe("scoreOf", () => {
  it("has no score and zero completeness with no data, and never scores missing data as bad", () => {
    const r = scoreOf(input({}));
    expect(r.total).toBeNull();
    expect(r.band).toBeNull();
    expect(r.completeness.percent).toBe(0);
    expect(r.preliminary).toBe(true);
    expect(r.rules.every((x) => x.state === "missing" || x.state === "later")).toBe(true);
  });

  it("scores only rules with data and rescales the pillar weights", () => {
    // Only G answered: conduct policy + practice, no convictions or fines → G = 100.
    const r = scoreOf(
      input({
        "B2.topics": topics({ conduct: { policy: true, practice: true } }),
        "B11.convictions": na,
        "B11.fines_eur": na,
      }),
    );
    expect(r.pillars.G).toEqual({ pillar: "G", earned: 70, possible: 70, score: 100 });
    // B2 also lets E8, S1 and S7 be scored, all not earned.
    expect(r.pillars.E.score).toBe(0);
    expect(r.pillars.S.score).toBe(0);
    expect(r.total).toBe(20);
    expect(r.band).toBe("E");
  });

  it("gives renewable electricity points in proportion", () => {
    const r = scoreOf(
      input({
        "B3.energy": done([
          { _row: "electricity", renewable_mwh: "5", nonrenewable_mwh: "5", total_mwh: "10" },
          { _row: "fuels", total_mwh: "0" },
        ]),
      }),
    );
    const e4 = r.rules.find((x) => x.id === "E4")!;
    expect(e4).toMatchObject({ state: "partial", earned: 7.5, points: 15 });
  });

  it("uses the footprint run for Scope 3 and the share of measured data", () => {
    const r = scoreOf(input({}, { run: { scope3Kg: "100", totalKg: "1000", activityKg: "600" } }));
    expect(r.rules.find((x) => x.id === "E2")!.state).toBe("earned");
    expect(r.rules.find((x) => x.id === "E3")!.state).toBe("earned");
    const low = scoreOf(input({}, { run: { scope3Kg: "0", totalKg: "1000", activityKg: "400" } }));
    expect(low.rules.find((x) => x.id === "E3")!.state).toBe("not_earned");
  });

  it("treats a gender pay gap that the law does not require as not applicable", () => {
    const r = scoreOf(input({ "B10.gender_pay_gap_pct": na }));
    expect(r.rules.find((x) => x.id === "S4")!.state).toBe("not_applicable");
    const inScore = r.rules
      .filter((x) => x.pillar === "S" && x.state !== "not_applicable" && x.state !== "later")
      .reduce((n, x) => n + x.points, 0);
    expect(r.pillars.S.possible).toBe(inScore);
    expect(r.rules.some((x) => x.pillar === "S" && x.state === "missing")).toBe(true);
  });

  it("caps training hours at full points", () => {
    const r = scoreOf(input({ "B10.training_hours": done("40") }));
    expect(r.rules.find((x) => x.id === "S3")).toMatchObject({ state: "earned", earned: 15 });
    const half = scoreOf(input({ "B10.training_hours": done("10") }));
    expect(half.rules.find((x) => x.id === "S3")).toMatchObject({ state: "partial", earned: 7.5 });
  });

  it("takes points away for convictions or fines", () => {
    const r = scoreOf(input({ "B11.convictions": done("1"), "B11.fines_eur": na }));
    expect(r.rules.find((x) => x.id === "G2")!.state).toBe("not_earned");
  });

  it("suggests the cheapest, biggest gains first, never rules that are not built yet", () => {
    const r = scoreOf(input({ "B2.topics": topics({}) }));
    expect(r.improvements.length).toBeLessThanOrEqual(5);
    // S1 and S7 (15 of 100 S points × 35% = 5.25) before G1 (25 × 20% = 5), all easy.
    expect(r.improvements.slice(0, 3).map((i) => i.ruleId)).toEqual(["S1", "S7", "G1"]);
    expect(r.improvements.map((i) => i.ruleId)).not.toContain("E5");
  });
});

describe("bands", () => {
  it("uses the published boundaries", () => {
    expect([80, 79, 65, 64, 50, 49, 35, 34, 0].map(bandFor)).toEqual([
      "A",
      "B",
      "B",
      "C",
      "C",
      "D",
      "D",
      "E",
      "E",
    ]);
  });
});

describe("completeness", () => {
  it("weights B3 double and does not count omitted datapoints", () => {
    const all = completenessOf(new Map(), { small: false });
    expect(all.percent).toBe(0);
    const b3 = all.sections.find((s) => s.code === "B3")!;
    expect(b3.required).toBe(6);
    const some = completenessOf(
      new Map([
        ["B3.scope1_t", { status: "complete" as const }],
        ["B9.fatalities", { status: "omitted" as const }],
      ]),
      { small: false },
    );
    expect(some.sections.find((s) => s.code === "B3")!.done).toBe(2);
    expect(some.sections.find((s) => s.code === "B9")!.done).toBe(0);
  });
  it("leaves B3, B6 and B7 out for 10 or fewer employees", () => {
    const small = completenessOf(new Map(), { small: true });
    expect(small.sections.find((s) => s.code === "B3")!.percent).toBeNull();
  });
});

describe("missing data (score-v3)", () => {
  it("never gives a high score to a company with little data", () => {
    // Only the footprint: both footprint rules earned, everything else missing.
    const r = scoreOf(input({}, { run: { scope3Kg: "100", totalKg: "1000", activityKg: "600" } }));
    expect(r.answeredTotal).toBe(100);
    expect(r.total).toBeLessThan(20);
    expect(r.band).toBe("E");
    expect(r.preliminary).toBe(true);
    expect(r.methodologyVersion).toBe("score-v3");
  });

  it("counts missing rules as possible points, not as answered", () => {
    const r = scoreOf(input({}, { run: { scope3Kg: "100", totalKg: "1000", activityKg: "600" } }));
    expect(r.pillars.S).toMatchObject({ earned: 0, score: 0 });
    expect(r.pillars.S.possible).toBeGreaterThan(0);
    expect(r.rules.filter((x) => x.pillar === "S").every((x) => x.state !== "earned")).toBe(true);
  });
});

describe("action plan rules (score-v2)", () => {
  const run = { scope3Kg: "10", totalKg: "100", activityKg: "60" };
  const rule = (r: ReturnType<typeof scoreOf>, id: string) => r.rules.find((x) => x.id === id)!;

  it("are 'later' without the plan, and missing without a footprint", () => {
    expect(rule(scoreOf(input({})), "E6").state).toBe("later");
    const noRun = scoreOf(input({}, { plan: { hasTarget: false, activeActions: 0 } }));
    expect(rule(noRun, "E6").state).toBe("missing");
    expect(rule(noRun, "E7").state).toBe("missing");
    expect(noRun.total).toBeNull();
  });

  it("score a target and up to two actions under way", () => {
    const none = scoreOf(input({}, { run, plan: { hasTarget: false, activeActions: 0 } }));
    expect(rule(none, "E6")).toMatchObject({ state: "not_earned", earned: 0 });
    expect(rule(none, "E7")).toMatchObject({ state: "not_earned", earned: 0 });
    const one = scoreOf(input({}, { run, plan: { hasTarget: true, activeActions: 1 } }));
    expect(rule(one, "E6")).toMatchObject({ state: "earned", earned: 10 });
    expect(rule(one, "E7")).toMatchObject({ state: "partial", earned: 5 });
    const many = scoreOf(input({}, { run, plan: { hasTarget: true, activeActions: 7 } }));
    expect(rule(many, "E7")).toMatchObject({ state: "earned", earned: 10 });
    expect(rule(none, "E7").section).toBe("plan");
  });
});
