import { describe, expect, it } from "vitest";
import {
  accidentRate,
  getDatapoint,
  getSection,
  isComplete,
  isSmallUndertaking,
  normaliseNumber,
  parseAnswer,
  sectionProgress,
  type StoredAnswer,
} from "./index";

const dp = (code: string) => getDatapoint(code)!;

describe("parseAnswer", () => {
  it("reads Bulgarian and English number typing exactly", () => {
    expect(normaliseNumber("1 234,5")).toBe("1234.5");
    expect(normaliseNumber("1,234.5")).toBe("1234.5");
    expect(parseAnswer(dp("B6.withdrawal_m3"), "0,1")).toEqual({ ok: true, value: "0.1" });
    expect(parseAnswer(dp("B6.withdrawal_m3"), "")).toEqual({ ok: true, value: null });
  });
  it("rejects negatives, fractions of people and percentages over 100", () => {
    expect(parseAnswer(dp("B6.withdrawal_m3"), "-5")).toEqual({ ok: false, error: "negative" });
    expect(parseAnswer(dp("B9.accidents"), "1.5")).toEqual({ ok: false, error: "not_an_integer" });
    expect(parseAnswer(dp("B10.collective_bargaining_pct"), "120")).toEqual({
      ok: false,
      error: "percent_range",
    });
    expect(parseAnswer(dp("B6.withdrawal_m3"), "abc")).toEqual({
      ok: false,
      error: "not_a_number",
    });
  });
  it("accepts only listed options and web links", () => {
    expect(parseAnswer(dp("B1.basis"), "consolidated").ok).toBe(true);
    expect(parseAnswer(dp("B1.basis"), "group")).toEqual({ ok: false, error: "unknown_option" });
    expect(parseAnswer(dp("B4.public_link"), "javascript:alert(1)")).toEqual({
      ok: false,
      error: "not_a_url",
    });
    expect(parseAnswer(dp("B4.public_link"), "https://example.com/report")).toEqual({
      ok: true,
      value: "https://example.com/report",
    });
  });
  it("checks tables: fixed rows, known columns, empty rows dropped", () => {
    const energy = parseAnswer(dp("B3.energy"), [
      { _row: "electricity", total_mwh: "12,5", junk: "x" },
      { _row: "fuels", total_mwh: "40" },
    ]);
    expect(energy).toEqual({
      ok: true,
      value: [
        { _row: "electricity", total_mwh: "12.5" },
        { _row: "fuels", total_mwh: "40" },
      ],
    });
    expect(parseAnswer(dp("B3.energy"), [{ _row: "gas", total_mwh: "1" }]).ok).toBe(false);
    expect(parseAnswer(dp("B5.sites"), [{ site: "", area: "" }])).toEqual({
      ok: true,
      value: null,
    });
    expect(parseAnswer(dp("B4.pollutants"), [{ pollutant: "NOx", medium: "fire" }]).ok).toBe(false);
  });
});

describe("completeness", () => {
  it("needs every fixed row and required cell", () => {
    expect(isComplete(dp("B3.energy"), [{ _row: "electricity", total_mwh: "1" }])).toBe(false);
    expect(
      isComplete(dp("B3.energy"), [
        { _row: "electricity", total_mwh: "1" },
        { _row: "fuels", total_mwh: "0" },
      ]),
    ).toBe(true);
  });
  it("does not count conditional datapoints, nor voluntary ones for 10 or fewer employees", () => {
    const b6 = getSection("B6")!;
    const none = new Map<string, StoredAnswer>();
    expect(sectionProgress(b6, none, { small: false })).toEqual({
      required: 1,
      done: 0,
      drafts: 0,
    });
    expect(sectionProgress(b6, none, { small: true })).toEqual({ required: 0, done: 0, drafts: 0 });
    const b11 = getSection("B11")!;
    expect(sectionProgress(b11, none, { small: false }).required).toBe(0);
  });
  it("counts not applicable and omitted as done", () => {
    const b9 = getSection("B9")!;
    const answers = new Map<string, StoredAnswer>([
      ["B9.accidents", { status: "complete", value: "0" }],
      ["B9.hours_worked", { status: "draft", value: null }],
      ["B9.accident_rate", { status: "complete", value: "0" }],
      ["B9.fatalities", { status: "omitted", value: null }],
    ]);
    expect(sectionProgress(b9, answers, { small: false })).toEqual({
      required: 4,
      done: 3,
      drafts: 1,
    });
  });
  it("applies the 10-employee relief by the number reported", () => {
    expect(isSmallUndertaking("10")).toBe(true);
    expect(isSmallUndertaking("10.5")).toBe(false);
    expect(isSmallUndertaking(null)).toBe(false);
  });
  it("calculates the accident rate per 200,000 hours", () => {
    expect(accidentRate("2", "100000")).toBe("4");
    expect(accidentRate("1", "0")).toBeNull();
  });
});
