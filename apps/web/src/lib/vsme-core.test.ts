import { VS_2026 } from "@esg/catalogue";
import { snapshotHash } from "@esg/pdf";
import { describe, expect, it } from "vitest";
import { buildVsmeSnapshot, openSections, vsmePreflight, type VsmeAnswer } from "./vsme-core";

const org = { legal_name: "Примерна ЕООД", eik: "131468980", nace_code: "49.41", country: "BG" };
const issue = {
  verifyCode: "7K3M-Q9TX-4HDE",
  version: 1,
  issuedAt: new Date("2026-12-13T08:00:00Z"),
  validUntil: "2027-12-13",
};
const required = VS_2026.sections.flatMap((s) =>
  s.datapoints.filter((d) => !d.conditional).map((d) => d.code),
);
/** Every required datapoint marked not applicable: enough to issue. */
const all = () =>
  new Map<string, VsmeAnswer>(
    required.map((code) => [code, { status: "not_applicable", value: null, reason: "x" }]),
  );

describe("vsmePreflight", () => {
  it("needs the ЕИК and every required datapoint closed", () => {
    expect(vsmePreflight(org, all(), false).every((c) => c.ok)).toBe(true);
    const missing = all();
    missing.delete("B9.accidents");
    expect(vsmePreflight(org, missing, false)).toContainEqual({ key: "questionnaire", ok: false });
    expect(openSections(missing, false)).toEqual([{ code: "B9", done: 3, required: 4 }]);
    expect(vsmePreflight({ ...org, eik: " " }, all(), false)).toContainEqual({
      key: "eik",
      ok: false,
    });
  });

  it("treats B3, B6 and B7 as voluntary for 10 or fewer employees", () => {
    const answers = all();
    answers.delete("B6.withdrawal_m3");
    expect(openSections(answers, false).map((s) => s.code)).toEqual(["B6"]);
    expect(openSections(answers, true)).toEqual([]);
  });
});

describe("buildVsmeSnapshot", () => {
  it("lists every datapoint in order, keeps reasons only for closed ones, and hashes stably", () => {
    const answers = all();
    answers.set("B1.employees", { status: "complete", value: "12", reason: "stale" });
    const make = () =>
      buildVsmeSnapshot({ org, year: 2025, answers, small: false, calculation: null, issue });
    const s = make();
    expect(s.datapoints.map((d) => d.code)).toEqual(
      VS_2026.sections.flatMap((x) => x.datapoints.map((d) => d.code)),
    );
    expect(s.datapoints.find((d) => d.code === "B1.employees")).toEqual({
      code: "B1.employees",
      state: "complete",
      value: "12",
      reason: null,
    });
    expect(s.datapoints.find((d) => d.code === "B1.subsidiaries")!.state).toBe("empty");
    expect(s.period).toEqual({ from: "2025-01-01", to: "2025-12-31" });
    expect(s.totals).toBeNull();
    expect(snapshotHash(make())).toBe(snapshotHash(s));
  });
});
