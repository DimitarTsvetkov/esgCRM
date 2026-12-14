"use server";

import { isLocale, type Locale } from "@esg/i18n";
import { revalidatePath } from "next/cache";
import { redirect } from "@/i18n/navigation";
import { runCalculation } from "@/lib/footprint";
import { canEdit, getActiveMembership, getMemberships, getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

/** Calculates the chosen year again and shows the new run. Older runs stay as they were. */
export async function calculateFootprint(formData: FormData): Promise<void> {
  const locale = (isLocale(formData.get("locale")) ? formData.get("locale") : "bg") as Locale;
  const user = await getUser();
  if (!user) redirect({ href: "/login", locale });
  const active = await getActiveMembership(await getMemberships(user!.id));
  if (!active) redirect({ href: "/onboarding", locale });
  const year = Number(formData.get("year"));
  if (!Number.isInteger(year) || year < 2010 || year > 2100) {
    redirect({ href: "/footprint", locale });
  }
  if (!canEdit(active, "footprint")) redirect({ href: `/footprint?year=${year}`, locale });

  const outcome = await runCalculation(await createClient(), active!.organizationId, year);
  revalidatePath(`/${locale}/footprint`);
  revalidatePath(`/${locale}/dashboard`);
  const query = new URLSearchParams({ year: String(year) });
  if (outcome.error) query.set("error", outcome.error);
  else query.set("done", "1");
  redirect({ href: `/footprint?${query.toString()}`, locale });
}
