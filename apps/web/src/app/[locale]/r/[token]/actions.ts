"use server";

import { isLocale, type Locale } from "@esg/i18n";
import { redirect } from "@/i18n/navigation";
import { isUuid } from "@/lib/crm-core";
import { dbErrorKey } from "@/lib/errors";
import { isRequestToken } from "@/lib/requests-core";
import { setActiveOrganization } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export interface ClaimState {
  error?: string;
}

/** Adds a request opened with its link to the chosen company's inbox, then opens it there. */
export async function claimRequest(_: ClaimState, formData: FormData): Promise<ClaimState> {
  const token = formData.get("token")?.toString() ?? "";
  const org = formData.get("org")?.toString() ?? "";
  const locale = isLocale(formData.get("locale")) ? (formData.get("locale") as Locale) : "bg";
  if (!isRequestToken(token) || !isUuid(org)) return { error: "generic" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("claim_data_request", { token, org });
  if (error || typeof data !== "string") return { error: dbErrorKey(error) };
  await setActiveOrganization(org);
  redirect({ href: `/inbox/${data}`, locale });
  return {};
}
