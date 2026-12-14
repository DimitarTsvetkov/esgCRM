"use server";

import { isLocale, type Locale } from "@esg/i18n";
import { isSelectableNace } from "@esg/validation/nace";
import { validateEik } from "@esg/validation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import { dbErrorKey } from "@/lib/errors";
import { isSetupStep, nextStep, stepNumber, SETUP_STEPS, type SetupStep } from "@/lib/profile-core";
import { getActiveMembership, getMemberships, getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export interface SetupState {
  error?: string;
  fieldErrors?: Record<string, string>;
}

// Row-level security enforces who may write (owners and admins). These actions validate input,
// save one step, and move on. Every step can also be skipped.

async function context(formData: FormData) {
  const locale = (isLocale(formData.get("locale")) ? formData.get("locale") : "bg") as Locale;
  const user = await getUser();
  if (!user) redirect({ href: "/login", locale });
  const active = await getActiveMembership(await getMemberships(user!.id));
  if (!active) redirect({ href: "/onboarding", locale });
  return { locale, organizationId: active!.organizationId, supabase: await createClient() };
}

async function advance(
  ctx: Awaited<ReturnType<typeof context>>,
  step: SetupStep,
  patch: Record<string, unknown>,
  skipped: boolean,
): Promise<SetupState> {
  const { data: current } = await ctx.supabase
    .from("organizations")
    .select("onboarding_step, onboarding_skipped")
    .eq("id", ctx.organizationId)
    .maybeSingle();
  const skippedList = new Set<string>(current?.onboarding_skipped ?? []);
  if (skipped) skippedList.add(step);
  else skippedList.delete(step);
  const following = nextStep(step);
  const reached = Math.max(
    current?.onboarding_step ?? 1,
    following ? stepNumber(following) : SETUP_STEPS.length,
  );
  const { error } = await ctx.supabase
    .from("organizations")
    .update({
      ...patch,
      onboarding_step: reached,
      onboarding_skipped: [...skippedList],
      ...(following === null ? { onboarding_completed_at: new Date().toISOString() } : {}),
    })
    .eq("id", ctx.organizationId)
    .select("id")
    .single();
  if (error) return { error: dbErrorKey(error) };
  revalidatePath(`/${ctx.locale}/dashboard`);
  redirect({ href: following ? `/setup/${following}` : "/dashboard", locale: ctx.locale });
  return {};
}

const optionalInt = z
  .string()
  .trim()
  .refine((v) => v === "" || /^\d{1,8}$/.test(v))
  .transform((v) => (v === "" ? null : Number(v)))
  .refine((v) => v === null || v <= 10_000_000);
const optionalDecimal = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v.replace(/\s/g, "").replace(",", ".")))
  .pipe(z.union([z.null(), z.string().regex(/^\d{1,14}(\.\d{1,6})?$/)]));

export async function skipStep(formData: FormData): Promise<void> {
  const step = formData.get("step");
  if (!isSetupStep(step)) return;
  const ctx = await context(formData);
  await advance(ctx, step, {}, true);
}

export async function saveCompany(_: SetupState, formData: FormData): Promise<SetupState> {
  const ctx = await context(formData);
  const parsed = z
    .object({
      legalName: z.string().trim().min(2).max(300),
      eik: z.string().trim(),
      naceCode: z.string().trim(),
      sizeBand: z.enum(["", "micro", "small", "medium", "large"]),
      reportingYear: z.coerce.number().int().min(2000).max(2100),
      revenueEur: optionalDecimal,
    })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "required" };
  const v = parsed.data;
  const fieldErrors: Record<string, string> = {};
  let eik: string | null = null;
  if (v.eik !== "") {
    const r = validateEik(v.eik);
    if (r.valid) eik = r.eik;
    else fieldErrors.eik = "company.eikInvalid";
  }
  const nace = v.naceCode.split(" ")[0] ?? "";
  if (nace !== "" && !isSelectableNace(nace)) fieldErrors.naceCode = "company.naceInvalid";
  if (Object.keys(fieldErrors).length > 0) return { fieldErrors };
  return advance(
    ctx,
    "company",
    {
      legal_name: v.legalName,
      eik,
      nace_code: nace || null,
      size_band: v.sizeBand || null,
      reporting_year: v.reportingYear,
      revenue_eur: v.revenueEur,
    },
    false,
  );
}

const siteSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(200),
  type: z.enum(["office", "warehouse", "plant", "shop", "other"]),
  city: z.string().trim().max(200),
  heating: z.enum([
    "",
    "none",
    "natural_gas",
    "district_heating",
    "electric",
    "heat_pump",
    "heating_oil",
    "lpg",
    "wood",
    "coal",
    "other",
  ]),
});
const vehicleSchema = z.object({
  kind: z.enum(["car", "van", "truck", "other"]),
  fuel: z.enum(["diesel", "petrol", "lpg", "cng", "ev", "hybrid", "other"]),
  count: z.coerce.number().int().min(1).max(100_000),
});

export async function saveOperations(_: SetupState, formData: FormData): Promise<SetupState> {
  const ctx = await context(formData);
  let sites: z.infer<typeof siteSchema>[];
  let vehicles: z.infer<typeof vehicleSchema>[];
  try {
    sites = z
      .array(siteSchema)
      .max(200)
      .parse(JSON.parse(String(formData.get("sites") ?? "[]")));
    vehicles = z
      .array(vehicleSchema)
      .max(200)
      .parse(JSON.parse(String(formData.get("vehicles") ?? "[]")));
  } catch {
    return { error: "required" };
  }
  const { supabase, organizationId } = ctx;
  // Sites: update the ones kept, add new ones, remove the ones taken out.
  const { data: existing } = await supabase
    .from("sites")
    .select("id")
    .eq("organization_id", organizationId);
  const keep = new Set(sites.flatMap((s) => (s.id ? [s.id] : [])));
  const removed = (existing ?? []).map((r) => r.id as string).filter((id) => !keep.has(id));
  if (removed.length > 0) {
    const { error } = await supabase.from("sites").delete().in("id", removed);
    if (error) return { error: dbErrorKey(error) };
  }
  for (const s of sites) {
    const row = {
      organization_id: organizationId,
      name: s.name,
      type: s.type,
      city: s.city || null,
      heating: s.heating || null,
    };
    const { error } = s.id
      ? await supabase.from("sites").update(row).eq("id", s.id)
      : await supabase.from("sites").insert(row);
    if (error) return { error: dbErrorKey(error) };
  }
  // Vehicle groups are simple counts: replace them.
  const del = await supabase.from("vehicles").delete().eq("organization_id", organizationId);
  if (del.error) return { error: dbErrorKey(del.error) };
  if (vehicles.length > 0) {
    const { error } = await supabase
      .from("vehicles")
      .insert(vehicles.map((v) => ({ ...v, organization_id: organizationId })));
    if (error) return { error: dbErrorKey(error) };
  }
  return advance(ctx, "operations", {}, false);
}

export async function savePeople(_: SetupState, formData: FormData): Promise<SetupState> {
  const ctx = await context(formData);
  const parsed = z
    .object({
      headcount: optionalInt,
      employeesFte: optionalDecimal,
      headcountWomen: optionalInt,
      headcountMen: optionalInt,
    })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "required" };
  const v = parsed.data;
  if (v.headcount !== null && (v.headcountWomen ?? 0) + (v.headcountMen ?? 0) > v.headcount) {
    return { fieldErrors: { headcountWomen: "people.genderTooMany" } };
  }
  return advance(
    ctx,
    "people",
    {
      headcount: v.headcount,
      employees_fte: v.employeesFte,
      headcount_women: v.headcountWomen,
      headcount_men: v.headcountMen,
    },
    false,
  );
}

export async function saveDataSource(_: SetupState, formData: FormData): Promise<SetupState> {
  const ctx = await context(formData);
  const choice = z
    .enum(["bank_upload", "accounting_export", "manual"])
    .safeParse(formData.get("choice"));
  if (!choice.success) return { error: "required" };
  return advance(ctx, "data", { data_source_choice: choice.data }, false);
}

export async function saveGoal(_: SetupState, formData: FormData): Promise<SetupState> {
  const ctx = await context(formData);
  const goal = z
    .enum(["bank_asked", "customer_asked", "tender", "own_initiative"])
    .safeParse(formData.get("goal"));
  if (!goal.success) return { error: "required" };
  return advance(ctx, "goal", { onboarding_goal: goal.data }, false);
}
