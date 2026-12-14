"use server";

import { isLocale, type Locale } from "@esg/i18n";
import { revalidatePath } from "next/cache";
import { redirect } from "@/i18n/navigation";
import { parseActivity, type ActivityErrors } from "@/lib/activity-input";
import { canEdit, getActiveMembership, getMemberships, getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export interface QuantityState {
  errors?: ActivityErrors;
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
  revalidatePath(`/${locale}/quantities`);
  revalidatePath(`/${locale}/footprint`);
}

/** Adds a quantity, or corrects one when the form carries its id. */
export async function saveQuantity(_: QuantityState, formData: FormData): Promise<QuantityState> {
  const ctx = await context(formData);
  if (!canEdit(ctx.active, "quantities")) return { errors: { form: "notAllowed" } };
  const parsed = parseActivity(formData);
  if (!parsed.ok) return { errors: parsed.errors };
  const v = parsed.value;
  const row = {
    activity_type: v.activityType,
    category_code: v.categoryCode,
    quantity: v.quantity,
    unit: v.unit,
    period_from: v.periodFrom,
    period_to: v.periodTo,
    site_id: v.siteId,
    vehicle_id: v.vehicleId,
    transaction_id: v.transactionId,
    note: v.note,
  };
  const { error } = v.id
    ? await ctx.supabase
        .from("activity_records")
        .update(row)
        .eq("id", v.id)
        .eq("organization_id", ctx.active.organizationId)
        .select("id")
        .single()
    : await ctx.supabase
        .from("activity_records")
        .insert({ ...row, organization_id: ctx.active.organizationId, created_by: ctx.user.id })
        .select("id")
        .single();
  if (error) {
    if (error.code === "23505") return { errors: { transactionId: "alreadyLinked" } };
    console.error("saveQuantity failed", error.message);
    return { errors: { form: "generic" } };
  }
  refresh(ctx.locale);
  const year = v.periodFrom.slice(0, 4);
  redirect({ href: `/quantities?year=${year}&saved=1`, locale: ctx.locale });
  return {};
}

export async function deleteQuantity(formData: FormData): Promise<void> {
  const ctx = await context(formData);
  const id = formData.get("id");
  const year = String(formData.get("year") ?? "");
  if (canEdit(ctx.active, "quantities") && typeof id === "string") {
    await ctx.supabase
      .from("activity_records")
      .delete()
      .eq("id", id)
      .eq("organization_id", ctx.active.organizationId);
    refresh(ctx.locale);
  }
  redirect({
    href: `/quantities?${/^\d{4}$/.test(year) ? `year=${year}&` : ""}deleted=1`,
    locale: ctx.locale,
  });
}
