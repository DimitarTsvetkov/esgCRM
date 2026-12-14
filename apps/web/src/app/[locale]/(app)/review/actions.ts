"use server";

import { CATEGORY_CODES } from "@esg/factors/taxonomy";
import { isLocale, type Locale } from "@esg/i18n";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import { applyDecisions, categorizePending } from "@/lib/categorize";
import { canEdit, getActiveMembership, getMemberships, getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export interface ReviewState {
  status?: "saved" | "error";
  message?: string;
  count?: number;
}

async function context(formData: FormData) {
  const locale = (isLocale(formData.get("locale")) ? formData.get("locale") : "bg") as Locale;
  const user = await getUser();
  if (!user) redirect({ href: "/login", locale });
  const active = await getActiveMembership(await getMemberships(user!.id));
  if (!active) redirect({ href: "/onboarding", locale });
  return { locale, user: user!, active: active!, supabase: await createClient() };
}

function refresh(locale: Locale) {
  revalidatePath(`/${locale}/review`);
  revalidatePath(`/${locale}/transactions`);
  revalidatePath(`/${locale}/dashboard`);
}

const TABS = new Set(["needs_review", "auto", "confirmed", "excluded"]);

const saveSchema = z.object({
  id: z.uuid(),
  category: z.enum(CATEGORY_CODES as [string, ...string[]]),
  applyToCounterparty: z.literal("on").optional(),
});

/** A person chooses the category. Optionally it becomes the company's rule for the counterparty. */
export async function saveCategory(_: ReviewState, formData: FormData): Promise<ReviewState> {
  const ctx = await context(formData);
  if (!canEdit(ctx.active, "categories")) return { status: "error", message: "team.notAllowed" };
  const parsed = saveSchema.safeParse({
    id: formData.get("id"),
    category: formData.get("category"),
    applyToCounterparty: formData.get("applyToCounterparty") ?? undefined,
  });
  if (!parsed.success) return { status: "error", message: "generic" };
  const { id, category, applyToCounterparty } = parsed.data;
  const ok = await applyDecisions(ctx.supabase, [
    {
      transaction_id: id,
      category_code: category,
      source: "user",
      status: "confirmed",
      confidence: 1,
    },
  ]);
  if (!ok) return { status: "error", message: "generic" };

  let others = 0;
  if (applyToCounterparty && category !== "unknown") {
    const { data: tx } = await ctx.supabase
      .from("transactions")
      .select("counterparty_norm")
      .eq("id", id)
      .maybeSingle();
    const norm = tx?.counterparty_norm as string | null | undefined;
    if (norm) {
      const { data: existing } = await ctx.supabase
        .from("categorization_rules")
        .select("id")
        .eq("organization_id", ctx.active.organizationId)
        .eq("counterparty_norm", norm)
        .maybeSingle();
      const rule = existing
        ? await ctx.supabase
            .from("categorization_rules")
            .update({ category_code: category })
            .eq("id", existing.id)
            .select("id")
            .single()
        : await ctx.supabase
            .from("categorization_rules")
            .insert({
              organization_id: ctx.active.organizationId,
              counterparty_norm: norm,
              category_code: category,
              created_by: ctx.user.id,
            })
            .select("id")
            .single();
      // Past payments to the same counterparty follow the rule too (except ones a person confirmed).
      const { data: same } = await ctx.supabase
        .from("transactions")
        .select("id")
        .eq("organization_id", ctx.active.organizationId)
        .eq("counterparty_norm", norm)
        .neq("categorization_status", "confirmed")
        .neq("id", id)
        .limit(5000);
      others = same?.length ?? 0;
      await applyDecisions(
        ctx.supabase,
        (same ?? []).map((t) => ({
          transaction_id: t.id,
          category_code: category,
          source: "rule_org",
          status: "auto",
          confidence: 1,
          reason: "Company rule",
          rule_id: rule.data?.id ?? null,
        })),
      );
    }
  }
  refresh(ctx.locale);
  // The saved row usually leaves the current tab, so the confirmation is shown at page level.
  const tab = TABS.has(String(formData.get("tab"))) ? String(formData.get("tab")) : "needs_review";
  const query = new URLSearchParams({
    tab,
    saved: "1",
    ...(applyToCounterparty ? { rule: String(others) } : {}),
  });
  redirect({ href: `/review?${query.toString()}`, locale: ctx.locale });
  return { status: "saved", count: others, message: applyToCounterparty ? "savedRule" : "saved" };
}

/** Confirms the suggested categories of the listed payments (skipping "unknown"). */
export async function acceptSuggestions(formData: FormData): Promise<void> {
  const ctx = await context(formData);
  if (!canEdit(ctx.active, "categories")) return;
  const ids = formData
    .getAll("ids")
    .filter((v): v is string => typeof v === "string")
    .slice(0, 200);
  const { data: rows } = await ctx.supabase
    .from("transactions")
    .select("id, category_code, category_confidence")
    .eq("organization_id", ctx.active.organizationId)
    .in("id", ids)
    .neq("category_code", "unknown")
    .not("category_code", "is", null);
  await applyDecisions(
    ctx.supabase,
    (rows ?? []).map((r) => ({
      transaction_id: r.id,
      category_code: r.category_code,
      source: "user",
      status: "confirmed",
      confidence: 1,
      reason: "Accepted suggestion",
    })),
  );
  refresh(ctx.locale);
  redirect({ href: `/review?accepted=${rows?.length ?? 0}`, locale: ctx.locale });
}

/** Runs categorisation for payments still pending (e.g. when the background run was cut short). */
export async function runCategorization(formData: FormData): Promise<void> {
  const ctx = await context(formData);
  if (!canEdit(ctx.active, "categories")) return;
  const outcome = await categorizePending(ctx.supabase, ctx.active.organizationId, ctx.locale);
  refresh(ctx.locale);
  const query = new URLSearchParams({
    ran: "1",
    decided: String(outcome.decided),
    review: String(outcome.needsReview),
    ...(outcome.aiFailed ? { aiFailed: "1" } : {}),
  });
  redirect({ href: `/review?${query.toString()}`, locale: ctx.locale });
}
