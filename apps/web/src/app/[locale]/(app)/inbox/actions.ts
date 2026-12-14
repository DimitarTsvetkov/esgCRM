"use server";

import { isLocale, type Locale } from "@esg/i18n";
import type { PassportSnapshot } from "@esg/pdf";
import { revalidatePath } from "next/cache";
import { redirect } from "@/i18n/navigation";
import { isUuid } from "@/lib/crm-core";
import { dbErrorKey } from "@/lib/errors";
import { partnerWorkspaces } from "@/lib/features";
import type { Submission } from "@/lib/requests-core";
import { loadScore } from "@/lib/score";
import { getActiveMembership, getMemberships, getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

// The company's side: start working on a request, share a passport, or say no.
// The database function checks the role (sharing and declining: owner or admin) and the status.

export interface RespondState {
  error?: string;
  fieldErrors?: Record<string, string>;
  ok?: boolean;
  values?: Record<string, string>;
}

const str = (formData: FormData, key: string) => String(formData.get(key) ?? "").trim();

async function context(formData: FormData) {
  const locale = (isLocale(formData.get("locale")) ? formData.get("locale") : "bg") as Locale;
  const user = await getUser();
  if (!user) redirect({ href: "/login", locale });
  const active = await getActiveMembership(await getMemberships(user!.id));
  if (!active || active.organizationType !== "sme" || !partnerWorkspaces()) {
    redirect({ href: "/dashboard", locale });
  }
  return { locale, org: active!.organizationId, supabase: await createClient() };
}

type Ctx = Awaited<ReturnType<typeof context>>;

/** The figures shared with the passport, frozen now: totals from its snapshot, score of its year. */
async function buildSubmission(ctx: Ctx, reportId: string): Promise<Submission | null> {
  const { data } = await ctx.supabase
    .from("reports")
    .select("snapshot, verify_code, valid_until, period_from")
    .eq("id", reportId)
    .eq("organization_id", ctx.org)
    .maybeSingle();
  if (!data) return null;
  const snapshot = data.snapshot as PassportSnapshot;
  const year = Number(String(data.period_from).slice(0, 4));
  const { result } = await loadScore(ctx.supabase, ctx.org, String(year));
  return {
    reportCode: data.verify_code as string,
    year,
    validUntil: data.valid_until as string,
    totalKg: snapshot.totals?.totalKg ?? null,
    scope1Kg: snapshot.totals?.scope1Kg ?? null,
    scope2Kg: snapshot.totals?.scope2LocationKg ?? null,
    scope3Kg: snapshot.totals?.scope3Kg ?? null,
    score: result.total,
    band: result.band,
    completeness: result.completeness.percent,
    preliminary: result.preliminary,
    methodology: result.methodologyVersion,
  };
}

export async function respondRequest(
  _prev: RespondState,
  formData: FormData,
): Promise<RespondState> {
  const ctx = await context(formData);
  const id = str(formData, "id");
  const action = str(formData, "action");
  if (!isUuid(id) || !["start", "submit", "decline"].includes(action)) return { error: "generic" };
  const values = { note: str(formData, "note"), report: str(formData, "report") };

  let report: string | null = null;
  let submission: Submission | null = null;
  const note = values.note;
  if (action === "decline") {
    if (!note) return { fieldErrors: { note: "requests.reasonRequired" }, values };
    if (note.length > 1000) return { fieldErrors: { note: "crm.tooLong" }, values };
  }
  if (action === "submit") {
    if (!isUuid(values.report)) return { fieldErrors: { report: "required" }, values };
    report = values.report;
    submission = await buildSubmission(ctx, report);
    if (!submission) return { fieldErrors: { report: "requests.reportNotShareable" }, values };
  }

  const { error } = await ctx.supabase.rpc("respond_to_data_request", {
    request: id,
    action,
    report,
    submission,
    note: action === "decline" ? note : null,
  });
  if (error) return { error: dbErrorKey(error), values };
  revalidatePath(`/${ctx.locale}/inbox`);
  revalidatePath(`/${ctx.locale}/inbox/${id}`);
  return { ok: true };
}
