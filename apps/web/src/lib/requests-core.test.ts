import { describe, expect, it } from "vitest";
import {
  defaultDueDate,
  filterCounts,
  isRequestOverdue,
  isRequestToken,
  parseRequestFilter,
  readSubmission,
  reportingYears,
  requestLink,
  statusTone,
} from "./requests-core";

describe("requests-core", () => {
  it("is overdue only while the company can still answer", () => {
    expect(isRequestOverdue("2026-12-01", "sent", "2026-12-13")).toBe(true);
    expect(isRequestOverdue("2026-12-01", "in_progress", "2026-12-13")).toBe(true);
    expect(isRequestOverdue("2026-12-13", "sent", "2026-12-13")).toBe(false);
    expect(isRequestOverdue("2026-12-01", "submitted", "2026-12-13")).toBe(false);
    expect(isRequestOverdue(null, "sent", "2026-12-13")).toBe(false);
  });

  it("builds the link and checks tokens", () => {
    const token = "a".repeat(64);
    expect(requestLink("https://app.example.com/", "bg", token)).toBe(
      `https://app.example.com/bg/r/${token}`,
    );
    expect(isRequestToken(token)).toBe(true);
    expect(isRequestToken("A".repeat(64))).toBe(false);
    expect(isRequestToken("abc")).toBe(false);
  });

  it("offers the current year and five before it, and a 30-day due date", () => {
    expect(reportingYears("2026-12-13")).toEqual([2026, 2025, 2024, 2023, 2022, 2021]);
    expect(defaultDueDate("2026-12-13")).toBe("2027-01-12");
  });

  it("counts statuses per filter group", () => {
    const c = filterCounts(["sent", "opened", "submitted", "accepted", "rejected", "withdrawn"]);
    expect(c).toEqual({ all: 6, waiting: 2, review: 1, rejected: 1, done: 2 });
    expect(parseRequestFilter("review")).toBe("review");
    expect(parseRequestFilter("nope")).toBe("all");
  });

  it("reads only well-formed submissions", () => {
    const ok = {
      reportCode: "AAAA-BBBB-CCCC",
      year: 2025,
      validUntil: "2027-12-13",
      totalKg: "186102.85",
      scope1Kg: "1",
      scope2Kg: "2",
      scope3Kg: null,
      score: 62,
      band: "B",
      completeness: 80,
      preliminary: false,
      methodology: "score-v1",
    };
    expect(readSubmission(ok)).toEqual(ok);
    expect(readSubmission({ score: 62 })).toBeNull();
    expect(readSubmission(null)).toBeNull();
  });

  it("gives every status a badge tone", () => {
    expect(statusTone("accepted")).toBe("good");
    expect(statusTone("submitted")).toBe("warning");
    expect(statusTone("declined")).toBe("critical");
    expect(statusTone("sent")).toBe("neutral");
  });
});
