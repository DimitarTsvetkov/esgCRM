import "server-only";
import { type LegalDocument, missingAcceptances } from "@esg/auth";
import type { Locale } from "@esg/i18n";
import { LEGAL_BG } from "@/content/legal/bg";
import { LEGAL_EN } from "@/content/legal/en";
import { fillPlaceholders, type LegalPage, legalValues, parseLegal } from "./legal-core";
import type { Membership } from "./session";
import { createClient } from "./supabase/server";

/** The page's text as blocks, with the operator's details filled in. */
export function legalBlocks(page: LegalPage, locale: Locale) {
  const source = locale === "en" ? LEGAL_EN : LEGAL_BG;
  return parseLegal(fillPlaceholders(source[page], legalValues()));
}

/** The person's own acceptances (row-level security shows only their rows). */
export async function loadAcceptances(userId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("legal_acceptances")
    .select("document, version, organization_id")
    .eq("user_id", userId);
  return (data ?? []).map((r) => ({
    document: r.document as string,
    version: r.version as string,
    organizationId: r.organization_id as string | null,
  }));
}

/** Documents this person still has to accept before working in the active company. */
export async function pendingLegal(
  userId: string,
  active: Membership | null,
): Promise<LegalDocument[]> {
  const accepted = await loadAcceptances(userId);
  const ownerOfActive =
    active != null && !active.support && (active.role === "owner" || active.role === "admin");
  return missingAcceptances(accepted, {
    organizationId: active?.organizationId ?? null,
    needsDpa: ownerOfActive,
  });
}
