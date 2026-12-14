"use server";

import { can, type Action } from "@esg/auth";
import { isLocale, type Locale } from "@esg/i18n";
import { revalidatePath } from "next/cache";
import { redirect } from "@/i18n/navigation";
import { issuePassport } from "@/lib/passport";
import { getActiveMembership, getMemberships, getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { issueVsmeReport } from "@/lib/vsme";

async function context(formData: FormData, action: Action = "reports.issue") {
  const locale = (isLocale(formData.get("locale")) ? formData.get("locale") : "bg") as Locale;
  const user = await getUser();
  if (!user) redirect({ href: "/login", locale });
  const active = await getActiveMembership(await getMemberships(user!.id));
  if (!active) redirect({ href: "/onboarding", locale });
  if (!can(active!.role, action)) redirect({ href: "/reports", locale });
  return { locale, orgId: active!.organizationId };
}

/** Issues a VSME Basic report for the chosen year in the chosen language. */
export async function issueVsmeAction(formData: FormData): Promise<void> {
  const { locale, orgId } = await context(formData);
  const year = Number(formData.get("year"));
  const language = formData.get("language");
  if (!Number.isInteger(year) || year < 2010 || year > 2100 || !isLocale(language)) {
    redirect({ href: "/reports/vsme?error=not_ready", locale });
  }
  const outcome = await issueVsmeReport(await createClient(), orgId, year, language as Locale);
  revalidatePath(`/${locale}/reports/vsme`);
  if ("error" in outcome)
    redirect({ href: `/reports/vsme?year=${year}&error=${outcome.error}`, locale });
  redirect({ href: `/reports/vsme?year=${year}&issued=1`, locale });
}

/** Issues an ESG Passport for the chosen year in the chosen language. */
export async function issuePassportAction(formData: FormData): Promise<void> {
  const { locale, orgId } = await context(formData);
  const year = Number(formData.get("year"));
  const language = formData.get("language");
  if (!Number.isInteger(year) || year < 2010 || year > 2100 || !isLocale(language)) {
    redirect({ href: "/reports?error=not_ready", locale });
  }
  const outcome = await issuePassport(await createClient(), orgId, year, language as Locale);
  revalidatePath(`/${locale}/reports`);
  if ("error" in outcome)
    redirect({ href: `/reports?year=${year}&error=${outcome.error}`, locale });
  redirect({ href: "/reports?issued=1", locale });
}

/** Revokes a passport with a reason; the public check page then says so. */
export async function revokeReportAction(formData: FormData): Promise<void> {
  const { locale } = await context(formData, "reports.revoke");
  const id = String(formData.get("reportId") ?? "");
  const back = formData.get("back") === "/reports/vsme" ? "/reports/vsme" : "/reports";
  const reason = String(formData.get("reason") ?? "").trim();
  if (reason.length < 3 || reason.length > 500) {
    redirect({ href: `${back}?revoke=${id}&error=reason`, locale });
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("revoke_report", { report_id: id, reason });
  revalidatePath(`/${locale}${back}`);
  if (error) {
    console.error("revoke_report failed", error.message);
    redirect({ href: `${back}?error=revoke`, locale });
  }
  redirect({ href: `${back}?revoked=1`, locale });
}
