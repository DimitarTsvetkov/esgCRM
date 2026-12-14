import { describe, expect, it } from "vitest";
import { actionSchema, pathwayRows, targetSchema, targetStatus, type Target } from "./plan-core";

const totals = [
  { year: 2024, runId: "a", scope1: "800", scope2Location: "200", scope3: "3000" },
  { year: 2025, runId: "b", scope1: "700", scope2Location: "150", scope3: "3100" },
];
const target: Target = {
  id: "t",
  scope: "s12",
  baseYear: 2024,
  baseKg: "1000",
  targetYear: 2028,
  reductionPct: "40",
  note: null,
};

describe("plan-core", () => {
  it("builds one row per year with actual and target", () => {
    const rows = pathwayRows(target, totals);
    expect(rows.map((r) => r.year)).toEqual([2024, 2025, 2026, 2027, 2028]);
    expect(rows[1]).toEqual({ year: 2025, actual: 850, target: 900 });
    expect(rows[4]).toEqual({ year: 2028, actual: null, target: 600 });
    expect(pathwayRows({ ...target, scope: "s123" }, totals)[0]?.actual).toBe(4000);
  });

  it("compares the latest year with the line", () => {
    const s = targetStatus(target, totals);
    expect(s).toMatchObject({
      year: 2025,
      actualKg: 850,
      allowedKg: 900,
      onTrack: true,
      targetKg: 600,
    });
    expect(s.progress).toBeCloseTo(0.375);
    expect(targetStatus(target, totals.slice(0, 1)).year).toBeNull();
  });

  it("validates target input", () => {
    const ok = targetSchema.safeParse({
      scope: "s12",
      baseYear: "2024",
      targetYear: "2030",
      reductionPct: "25,2",
    });
    expect(ok.success && ok.data.reductionPct).toBe(25.2);
    expect(ok.success && ok.data.note).toBeNull();
    const bad = targetSchema.safeParse({
      scope: "s12",
      baseYear: "2024",
      targetYear: "2060",
      reductionPct: "40",
    });
    expect(bad.success).toBe(false);
    expect(
      targetSchema.safeParse({
        scope: "s12",
        baseYear: "2024",
        targetYear: "2030",
        reductionPct: "0",
      }).success,
    ).toBe(false);
  });

  it("validates action input", () => {
    const a = actionSchema.parse({
      title: " LED ",
      estKg: "1 200,5",
      scope: "2",
      costBand: "",
      dueDate: "",
      ownerUserId: "",
    });
    expect(a).toMatchObject({
      title: "LED",
      estKg: "1200.5",
      scope: 2,
      costBand: null,
      dueDate: null,
      ownerUserId: null,
      status: "planned",
    });
    expect(actionSchema.safeParse({ title: "x", estKg: "abc" }).success).toBe(false);
    expect(actionSchema.safeParse({ title: "" }).success).toBe(false);
  });
});
