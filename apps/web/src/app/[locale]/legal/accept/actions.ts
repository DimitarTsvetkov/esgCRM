"use server";

import { LEGAL_VERSIONS, type LegalDocument } from "@esg/auth";
import { isLocale, type Locale } from "@esg/i18n";
import { redirect } from "@/i18n/navigation";
import { pendingLegal } from "@/lib/legal";
import { getActiveMembership, getMemberships, getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export interface AcceptState {
  error?: string;
}

/** Records acceptance of the documents the person still had to accept. */
export async function acceptPending(_: AcceptState, formData: FormData): Promise<AcceptState> {
  const locale = (isLocale(formData.get("locale")) ? formData.get("locale") : "bg") as Locale;
  const user = await getUser();
  if (!user) return redirect({ href: "/login", locale });
  const active = await getActiveMembership(await getMemberships(user.id));
  const pending = await pendingLegal(user.id, active);
  const wantsTerms = pending.includes("terms") || pending.includes("privacy");
  if (wantsTerms && formData.get("acceptTerms") !== "on") return { error: "legal.acceptRequired" };
  if (pending.includes("dpa") && formData.get("acceptDpa") !== "on")
    return { error: "legal.acceptRequired" };
  const supabase = await createClient();
  const personal = pending.filter((d): d is Exclude<LegalDocument, "dpa"> => d !== "dpa");
  if (personal.length) {
    const { error } = await supabase.rpc("accept_legal", {
      documents: personal,
      versions: personal.map((d) => LEGAL_VERSIONS[d]),
    });
    if (error) return { error: "generic" };
  }
  if (pending.includes("dpa") && active) {
    const { error } = await supabase.rpc("accept_legal", {
      documents: ["dpa"],
      versions: [LEGAL_VERSIONS.dpa],
      org: active.organizationId,
    });
    if (error) return { error: "generic" };
  }
  return redirect({ href: "/dashboard", locale });
}
