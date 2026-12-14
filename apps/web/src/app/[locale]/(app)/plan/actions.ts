"use server";

import { estimateFor, libraryAction } from "@esg/calc";
import { can } from "@esg/auth";
import { isLocale, type Locale } from "@esg/i18n";
import { getTranslations } from "next-intl/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { dbErrorKey } from "@/lib/errors";
import { loadCategoryKg, loadYearTotals } from "@/lib/plan";
import {
  actionSchema,
  formObject,
  isLibraryKey,
  PLAN_STATUSES,
  targetSchema,
} from "@/lib/plan-core";
import { canEdit, getActiveMembership, getMemberships, getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

// Row-level security decides who may change what (migration 0031). These actions validate
// input and translate database errors into messages.

export interface PlanState {
  error?: string;
  fieldErrors?: Record<string, string>;
  ok?: boolean;
  /** What the user typed, sent back on an error so the form keeps it (React resets forms). */
  values?: Record<string, string>;
}

async function context(form: FormData) {
  const locale = (isLocale(form.get("locale")) ? form.get("locale") : "bg") as Locale;
  const user = await getUser();
  if (!user) return null;
  const active = await getActiveMembership(await getMemberships(user.id));
  if (!active || active.organizationType !== "sme") return null;
  return { locale, user, active, supabase: await createClient() };
}

function planError(error: { message?: string; code?: string } | null): string {
  if (!error) return "generic";
  if (error.code === "23505") return "plan.targetExists";
  const known: Record<string, string> = {
    base_run_required: "plan.baseRunRequired",
    base_year_mismatch: "plan.baseRunRequired",
    base_empty: "plan.baseEmpty",
    already_archived: "plan.changed",
    owner_not_member: "plan.ownerNotMember",
  };
  return (error.message && known[error.message]) || dbErrorKey(error);
}

function refresh() {
  revalidatePath("/[locale]/plan", "page");
  revalidatePath("/[locale]/score", "page");
  revalidatePath("/[locale]/dashboard", "page");
}

function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "");
    if (!key || out[key]) continue;
    out[key] =
      key === "targetYear" && issue.message === "years"
        ? "plan.invalid.years"
        : `plan.invalid.${key}`;
  }
  return out;
}

// ── Targets ─────────────────────────────────────────────────────────────────────

export async function createTarget(_prev: PlanState, form: FormData): Promise<PlanState> {
  const values = formObject(form);
  const ctx = await context(form);
  if (!ctx || !can(ctx.active.role, "plan.manage")) return { error: "team.notAllowed", values };
  const parsed = targetSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values };
  const v = parsed.data;
  const org = ctx.active.organizationId;
  const run = (await loadYearTotals(ctx.supabase, org)).find((t) => t.year === v.baseYear);
  if (!run) return { fieldErrors: { baseYear: "plan.baseRunRequired" }, values };
  const { error } = await ctx.supabase.from("reduction_targets").insert({
    organization_id: org,
    scope: v.scope,
    base_year: v.baseYear,
    base_run_id: run.runId,
    target_year: v.targetYear,
    reduction_pct: v.reductionPct,
    note: v.note,
    created_by: ctx.user.id,
  });
  if (error) return { error: planError(error), values };
  refresh();
  return { ok: true };
}

export async function archiveTarget(form: FormData): Promise<void> {
  const ctx = await context(form);
  const id = z.uuid().safeParse(form.get("id"));
  if (!ctx || !id.success || !can(ctx.active.role, "plan.manage")) return;
  await ctx.supabase.rpc("archive_reduction_target", { target: id.data });
  refresh();
}

// ── Actions ─────────────────────────────────────────────────────────────────────

/** Adds an action from the library, with the estimate from the latest footprint. */
export async function addLibraryAction(_prev: PlanState, form: FormData): Promise<PlanState> {
  const ctx = await context(form);
  const key = form.get("key");
  if (!ctx || !canEdit(ctx.active, "action_plan")) return { error: "team.notAllowed" };
  if (!isLibraryKey(key)) return { error: "generic" };
  const entry = libraryAction(key)!;
  const org = ctx.active.organizationId;
  const latest = (await loadYearTotals(ctx.supabase, org)).at(-1);
  const estimate = latest
    ? estimateFor(key, await loadCategoryKg(ctx.supabase, latest.runId))
    : null;
  const t = await getTranslations({ locale: ctx.locale, namespace: "plan.library" });
  const { error } = await ctx.supabase.from("plan_actions").insert({
    organization_id: org,
    library_key: key,
    title: t(`${key}.title` as never),
    scope: entry.scope,
    cost_band: entry.costBand,
    est_reduction_kg: estimate ? estimate.toFixed() : null,
    created_by: ctx.user.id,
    updated_by: ctx.user.id,
  });
  if (error) return { error: planError(error) };
  refresh();
  return { ok: true };
}

function actionRow(v: z.infer<typeof actionSchema>) {
  return {
    title: v.title,
    description: v.description,
    scope: v.scope,
    est_reduction_kg: v.estKg,
    cost_band: v.costBand,
    owner_user_id: v.ownerUserId,
    due_date: v.dueDate,
    status: v.status,
  };
}

export async function createAction(_prev: PlanState, form: FormData): Promise<PlanState> {
  const values = formObject(form);
  const ctx = await context(form);
  if (!ctx || !canEdit(ctx.active, "action_plan")) return { error: "team.notAllowed", values };
  const parsed = actionSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values };
  const { error } = await ctx.supabase.from("plan_actions").insert({
    organization_id: ctx.active.organizationId,
    ...actionRow(parsed.data),
    created_by: ctx.user.id,
    updated_by: ctx.user.id,
  });
  if (error) return { error: planError(error), values };
  refresh();
  return { ok: true };
}

export async function updateAction(_prev: PlanState, form: FormData): Promise<PlanState> {
  const values = formObject(form);
  const ctx = await context(form);
  const id = z.uuid().safeParse(values.id);
  if (!ctx || !id.success || !canEdit(ctx.active, "action_plan")) {
    return { error: "team.notAllowed", values };
  }
  const parsed = actionSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values };
  const { data, error } = await ctx.supabase
    .from("plan_actions")
    .update({ ...actionRow(parsed.data), updated_by: ctx.user.id })
    .eq("id", id.data)
    .eq("organization_id", ctx.active.organizationId)
    .select("id");
  if (error) return { error: planError(error), values };
  if (!data || data.length === 0) return { error: "team.notAllowed", values };
  refresh();
  // Sent back so the form shows what was saved (React resets a form after its action).
  return { ok: true, values };
}

/** Quick status change from the list (one button press). */
export async function setActionStatus(form: FormData): Promise<void> {
  const ctx = await context(form);
  const id = z.uuid().safeParse(form.get("id"));
  const status = z.enum(PLAN_STATUSES).safeParse(form.get("status"));
  if (!ctx || !id.success || !status.success || !canEdit(ctx.active, "action_plan")) return;
  await ctx.supabase
    .from("plan_actions")
    .update({ status: status.data, updated_by: ctx.user.id })
    .eq("id", id.data)
    .eq("organization_id", ctx.active.organizationId);
  refresh();
}

export async function deleteAction(form: FormData): Promise<void> {
  const ctx = await context(form);
  const id = z.uuid().safeParse(form.get("id"));
  if (!ctx || !id.success || !can(ctx.active.role, "plan.manage")) return;
  await ctx.supabase
    .from("plan_actions")
    .delete()
    .eq("id", id.data)
    .eq("organization_id", ctx.active.organizationId);
  refresh();
}
