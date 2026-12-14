"use server";

import { isLocale, type Locale } from "@esg/i18n";
import { redirect } from "@/i18n/navigation";
import { dbErrorKey } from "@/lib/errors";
import { setActiveOrganization } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export interface AcceptState {
  error?: string;
}

export async function acceptInvitation(_: AcceptState, formData: FormData): Promise<AcceptState> {
  const token = formData.get("token")?.toString() ?? "";
  const locale = isLocale(formData.get("locale")) ? (formData.get("locale") as Locale) : "bg";
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("accept_invitation", { token });
  if (error || typeof data !== "string") return { error: dbErrorKey(error) };
  await setActiveOrganization(data);
  redirect({ href: "/dashboard", locale });
  return {};
}
