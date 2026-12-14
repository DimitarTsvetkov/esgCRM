import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { CompanyProfile } from "./profile-core";

export interface SiteRow {
  id: string;
  name: string;
  type: string;
  city: string | null;
  heating: string | null;
}
export interface VehicleRow {
  id: string;
  kind: string;
  fuel: string;
  count: number;
}

export async function loadProfile(organizationId: string): Promise<{
  profile: CompanyProfile;
  sites: SiteRow[];
  vehicles: VehicleRow[];
} | null> {
  const supabase = await createClient();
  const [{ data: org }, { data: sites }, { data: vehicles }] = await Promise.all([
    supabase
      .from("organizations")
      .select(
        "legal_name, eik, nace_code, size_band, reporting_year, revenue_eur, headcount, employees_fte, headcount_women, headcount_men, data_source_choice, onboarding_goal, onboarding_step, onboarding_skipped, onboarding_completed_at",
      )
      .eq("id", organizationId)
      .maybeSingle(),
    supabase
      .from("sites")
      .select("id, name, type, city, heating")
      .eq("organization_id", organizationId)
      .order("created_at"),
    supabase
      .from("vehicles")
      .select("id, kind, fuel, count")
      .eq("organization_id", organizationId)
      .order("created_at"),
  ]);
  if (!org) return null;
  const siteRows = (sites ?? []) as SiteRow[];
  const vehicleRows = (vehicles ?? []) as VehicleRow[];
  return {
    profile: {
      legalName: org.legal_name,
      eik: org.eik,
      naceCode: org.nace_code,
      sizeBand: org.size_band,
      reportingYear: org.reporting_year,
      revenueEur: org.revenue_eur === null ? null : String(org.revenue_eur),
      headcount: org.headcount,
      employeesFte: org.employees_fte === null ? null : String(org.employees_fte),
      headcountWomen: org.headcount_women,
      headcountMen: org.headcount_men,
      dataSourceChoice: org.data_source_choice,
      onboardingGoal: org.onboarding_goal,
      onboardingStep: org.onboarding_step,
      onboardingSkipped: org.onboarding_skipped ?? [],
      onboardingCompletedAt: org.onboarding_completed_at,
      siteCount: siteRows.length,
      vehicleCount: vehicleRows.reduce((n, v) => n + v.count, 0),
    },
    sites: siteRows,
    vehicles: vehicleRows,
  };
}
