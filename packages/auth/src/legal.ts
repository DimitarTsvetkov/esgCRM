/**
 * Versions of the legal texts a person accepts. Raise a version when the text changes in a way
 * people must accept again; the app then asks everyone once more. Versions match the database
 * check `^[0-9a-z.-]{1,40}$`. A version ending in "-draft" marks a text that a lawyer has not
 * reviewed yet: the launch check refuses to go live with it.
 */
export const LEGAL_DOCUMENTS = ["terms", "privacy", "dpa"] as const;
export type LegalDocument = (typeof LEGAL_DOCUMENTS)[number];

export const LEGAL_VERSIONS: Readonly<Record<LegalDocument, string>> = {
  terms: "2026-12-draft",
  privacy: "2026-12-draft",
  dpa: "2026-12-draft",
};

export function isDraftVersion(version: string): boolean {
  return version.endsWith("-draft");
}

/** Which current documents a person still has to accept, given what they accepted before. */
export function missingAcceptances(
  accepted: readonly { document: string; version: string; organizationId?: string | null }[],
  opts: { organizationId?: string | null; needsDpa?: boolean } = {},
): LegalDocument[] {
  const has = (doc: LegalDocument, org?: string | null) =>
    accepted.some(
      (a) =>
        a.document === doc &&
        a.version === LEGAL_VERSIONS[doc] &&
        (org === undefined || (a.organizationId ?? null) === org),
    );
  const missing: LegalDocument[] = [];
  if (!has("terms")) missing.push("terms");
  if (!has("privacy")) missing.push("privacy");
  if (opts.needsDpa && opts.organizationId && !has("dpa", opts.organizationId)) missing.push("dpa");
  return missing;
}
