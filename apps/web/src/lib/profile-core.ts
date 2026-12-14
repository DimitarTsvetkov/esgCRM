// Company profile: the onboarding steps and how complete the profile is. Pure, no I/O.

export const SETUP_STEPS = ["company", "operations", "people", "data", "goal"] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];

export function isSetupStep(value: unknown): value is SetupStep {
  return typeof value === "string" && (SETUP_STEPS as readonly string[]).includes(value);
}

export function stepNumber(step: SetupStep): number {
  return SETUP_STEPS.indexOf(step) + 1;
}

export function nextStep(step: SetupStep): SetupStep | null {
  return SETUP_STEPS[stepNumber(step)] ?? null;
}

export function previousStep(step: SetupStep): SetupStep | null {
  const i = stepNumber(step) - 2;
  return i >= 0 ? SETUP_STEPS[i]! : null;
}

export interface CompanyProfile {
  legalName: string;
  eik: string | null;
  naceCode: string | null;
  sizeBand: string | null;
  reportingYear: number | null;
  revenueEur: string | null;
  headcount: number | null;
  employeesFte: string | null;
  headcountWomen: number | null;
  headcountMen: number | null;
  dataSourceChoice: string | null;
  onboardingGoal: string | null;
  onboardingStep: number;
  onboardingSkipped: string[];
  onboardingCompletedAt: string | null;
  siteCount: number;
  vehicleCount: number;
}

/** What counts towards the completeness meter (VS B1 basis for preparation, plus setup choices). */
const CHECKS: ReadonlyArray<(p: CompanyProfile) => boolean> = [
  (p) => !!p.eik,
  (p) => !!p.naceCode,
  (p) => !!p.sizeBand,
  (p) => p.reportingYear !== null,
  (p) => p.revenueEur !== null,
  (p) => p.siteCount > 0,
  (p) => p.headcount !== null,
  (p) => p.dataSourceChoice !== null,
  (p) => p.onboardingGoal !== null,
];

export function profileCompleteness(p: CompanyProfile): number {
  const done = CHECKS.filter((c) => c(p)).length;
  return Math.round((done / CHECKS.length) * 100);
}

/** The step to continue with: the next unsaved step, or the first skipped one once finished. */
export function resumeStep(p: CompanyProfile): SetupStep {
  // After the wizard is finished, go back to the first step that was skipped.
  if (p.onboardingCompletedAt !== null) {
    return SETUP_STEPS.find((s) => p.onboardingSkipped.includes(s)) ?? "company";
  }
  const step = Math.min(Math.max(p.onboardingStep, 1), SETUP_STEPS.length);
  return SETUP_STEPS[step - 1]!;
}
