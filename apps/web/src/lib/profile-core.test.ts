import { describe, expect, it } from "vitest";
import {
  nextStep,
  previousStep,
  profileCompleteness,
  resumeStep,
  type CompanyProfile,
} from "./profile-core";

const empty: CompanyProfile = {
  legalName: "Example Logistics",
  eik: null,
  naceCode: null,
  sizeBand: null,
  reportingYear: null,
  revenueEur: null,
  headcount: null,
  employeesFte: null,
  headcountWomen: null,
  headcountMen: null,
  dataSourceChoice: null,
  onboardingGoal: null,
  onboardingStep: 1,
  onboardingSkipped: [],
  onboardingCompletedAt: null,
  siteCount: 0,
  vehicleCount: 0,
};

describe("company profile", () => {
  it("counts completeness", () => {
    expect(profileCompleteness(empty)).toBe(0);
    expect(
      profileCompleteness({ ...empty, eik: "203445228", naceCode: "49.41", siteCount: 2 }),
    ).toBe(33);
  });

  it("walks the steps in order", () => {
    expect(nextStep("company")).toBe("operations");
    expect(nextStep("goal")).toBeNull();
    expect(previousStep("company")).toBeNull();
    expect(previousStep("people")).toBe("operations");
  });

  it("resumes where the user stopped", () => {
    expect(resumeStep({ ...empty, onboardingStep: 3 })).toBe("people");
    expect(resumeStep({ ...empty, onboardingStep: 99 })).toBe("goal");
    const finished = { ...empty, onboardingStep: 5, onboardingCompletedAt: "2026-12-12T10:00:00Z" };
    expect(resumeStep({ ...finished, onboardingSkipped: ["goal", "data"] })).toBe("data");
    expect(resumeStep(finished)).toBe("company");
  });
});
