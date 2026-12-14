// Feature switches, read from the server environment at request time.

/**
 * Workspaces for banks, buyers and accounting partners: the CRM, data requests and the SME's
 * request inbox. Off by default: the product launches for SMEs alone, and an SME shares its
 * ESG Passport itself. Turn on with FEATURE_PARTNER_WORKSPACES=on (see .env.example).
 */
export function partnerWorkspaces(): boolean {
  return process.env.FEATURE_PARTNER_WORKSPACES === "on";
}

/** The kinds of workspace a user may create right now. */
export function creatableOrgTypes(): readonly ("sme" | "partner" | "bank" | "buyer")[] {
  return partnerWorkspaces() ? ["sme", "partner", "bank", "buyer"] : ["sme"];
}
