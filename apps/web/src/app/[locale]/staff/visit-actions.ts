"use server";

import { isLocale, type Locale } from "@esg/i18n";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import { getMemberships, getUser, setActiveOrganization } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

/** Ends a staff member's support visit from the banner in the app and returns to the console. */
export async function endVisitAction(formData: FormData) {
  const locale = (isLocale(formData.get("locale")) ? formData.get("locale") : "bg") as Locale;
  const user = await getUser();
  if (!user) redirect({ href: "/login", locale });
  const org = z.string().uuid().parse(formData.get("orgId"));
  const supabase = await createClient();
  await supabase.rpc("end_support_access", {
    access: z.string().uuid().parse(formData.get("accessId")),
  });
  // Back to a workspace of their own, if they have one.
  const own = (await getMemberships(user!.id)).find((m) => !m.support);
  if (own) await setActiveOrganization(own.organizationId);
  redirect({ href: `/staff/orgs/${org}?done=ended`, locale });
}
