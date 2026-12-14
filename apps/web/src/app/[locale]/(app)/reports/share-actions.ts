"use server";

import { can } from "@esg/auth";
import { canUseFeature } from "@esg/billing";
import { isLocale, type Locale } from "@esg/i18n";
import { revalidatePath } from "next/cache";
import { redirect } from "@/i18n/navigation";
import { loadSubscription } from "@/lib/billing";
import { isUuid } from "@/lib/crm-core";
import { dbErrorKey } from "@/lib/errors";
import { expiryFrom, isExpiryDays, type ExpiryDays } from "@/lib/share-core";
import { getActiveMembership, getMemberships, getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

// The company shares its own ESG Passport by link. Owners and admins only (the database checks
// the role, the plan and that the passport is valid; these actions give friendly messages first).

export interface ShareState {
  error?: string;
  fieldErrors?: Record<string, string>;
  ok?: boolean;
  values?: Record<string, string>;
}

async function context(formData: FormData) {
  const locale = (isLocale(formData.get("locale")) ? formData.get("locale") : "bg") as Locale;
  const user = await getUser();
  if (!user) redirect({ href: "/login", locale });
  const active = await getActiveMembership(await getMemberships(user!.id));
  if (!active || active.organizationType !== "sme" || !can(active.role, "reports.share")) {
    redirect({ href: "/reports", locale });
  }
  return {
    locale,
    userId: user!.id,
    org: active!.organizationId,
    supabase: await createClient(),
  };
}

export async function createShareLink(_prev: ShareState, formData: FormData): Promise<ShareState> {
  const ctx = await context(formData);
  const values = {
    report: String(formData.get("report") ?? ""),
    label: String(formData.get("label") ?? "").trim(),
    days: String(formData.get("days") ?? ""),
  };
  const { subscription } = await loadSubscription(ctx.supabase, ctx.org);
  if (!canUseFeature(subscription, "shareLinks")) return { error: "share.planRequired", values };
  const fieldErrors: Record<string, string> = {};
  if (!isUuid(values.report)) fieldErrors.report = "required";
  if (!values.label) fieldErrors.label = "share.labelRequired";
  else if (values.label.length > 200) fieldErrors.label = "crm.tooLong";
  const days = Number(values.days);
  if (!isExpiryDays(days)) fieldErrors.days = "required";
  if (Object.keys(fieldErrors).length) return { fieldErrors, values };

  const { error } = await ctx.supabase.from("share_links").insert({
    organization_id: ctx.org,
    report_id: values.report,
    label: values.label,
    expires_at: expiryFrom(new Date(), days as ExpiryDays).toISOString(),
    created_by: ctx.userId,
  });
  if (error) return { error: dbErrorKey(error), values };
  revalidatePath(`/${ctx.locale}/reports`);
  return { ok: true };
}

export async function revokeShareLink(formData: FormData): Promise<void> {
  const ctx = await context(formData);
  const id = String(formData.get("id") ?? "");
  if (isUuid(id)) {
    const { error } = await ctx.supabase.rpc("revoke_share_link", { link: id });
    if (error) console.error("revoke_share_link failed", error.message);
  }
  revalidatePath(`/${ctx.locale}/reports`);
  redirect({ href: "/reports?linkRevoked=1#share", locale: ctx.locale });
}
