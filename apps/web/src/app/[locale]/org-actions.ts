"use server";

import { LEGAL_VERSIONS } from "@esg/auth";
import { isLocale, type Locale } from "@esg/i18n";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import { dbErrorKey, safeNextPath } from "@/lib/errors";
import { creatableOrgTypes } from "@/lib/features";
import { getMemberships, getUser, setActiveOrganization } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export interface OrgState {
  error?: string;
}

const createSchema = z.object({
  locale: z.string().refine(isLocale),
  legalName: z.string().trim().min(2).max(300),
  type: z.enum(["sme", "partner", "bank", "buyer"]),
  acceptDpa: z.literal("on"),
  // Shown only to people who have not accepted the current terms yet (Google, magic link).
  acceptTerms: z.literal("on").optional(),
});

export async function createOrganization(_: OrgState, formData: FormData): Promise<OrgState> {
  const parsed = createSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    return { error: field === "acceptDpa" ? "legal.acceptRequired" : "required" };
  }
  const { legalName, type, locale, acceptTerms } = parsed.data;
  // Bank, buyer and partner workspaces only while that feature is switched on.
  if (!creatableOrgTypes().includes(type)) return { error: "required" };
  const supabase = await createClient();
  if (acceptTerms) {
    const { error } = await supabase.rpc("accept_legal", {
      documents: ["terms", "privacy"],
      versions: [LEGAL_VERSIONS.terms, LEGAL_VERSIONS.privacy],
    });
    if (error) return { error: dbErrorKey(error) };
  }
  const { data, error } = await supabase.rpc("create_organization", {
    legal_name: legalName,
    org_type: type,
    default_locale: locale,
  });
  if (error || typeof data !== "string") return { error: dbErrorKey(error) };
  // The creator is the owner, so they accept the data processing agreement for the company.
  const dpa = await supabase.rpc("accept_legal", {
    documents: ["dpa"],
    versions: [LEGAL_VERSIONS.dpa],
    org: data,
  });
  if (dpa.error) console.error("accept_legal dpa failed", dpa.error.message);
  await setActiveOrganization(data);
  // A new SME goes straight into the company profile wizard (step 1.1).
  redirect({ href: type === "sme" ? "/setup/company" : "/dashboard", locale: locale as Locale });
  return {};
}

export async function switchOrganization(formData: FormData): Promise<void> {
  const locale = isLocale(formData.get("locale")) ? (formData.get("locale") as Locale) : "bg";
  const organizationId = formData.get("organizationId")?.toString();
  const user = await getUser();
  if (!user) return redirect({ href: "/login", locale });
  // Only switch to an organisation the user really belongs to.
  const memberships = await getMemberships(user.id);
  if (organizationId && memberships.some((m) => m.organizationId === organizationId)) {
    await setActiveOrganization(organizationId);
  }
  redirect({
    href: safeNextPath(formData.get("returnTo")?.toString()),
    locale,
  });
}
