// Maps error codes from Supabase Auth and our database functions to message keys under "errors".
// Server code returns codes; the UI translates them, so errors show in the user's language.

const AUTH_CODES: Record<string, string> = {
  invalid_credentials: "auth.invalidCredentials",
  user_already_exists: "auth.userExists",
  email_exists: "auth.userExists",
  weak_password: "auth.weakPassword",
  over_email_send_rate_limit: "auth.rateLimited",
  over_request_rate_limit: "auth.rateLimited",
  email_not_confirmed: "auth.emailNotConfirmed",
  provider_disabled: "auth.providerDisabled",
  validation_failed: "auth.providerDisabled",
};

const DB_CODES: Record<string, string> = {
  not_allowed: "team.notAllowed",
  already_member: "team.alreadyMember",
  owner_role_not_invitable: "team.ownerNotInvitable",
  invalid_email: "invalidEmail",
  invitation_not_found: "invite.notFound",
  invitation_expired: "invite.expired",
  invitation_already_used: "invite.alreadyUsed",
  invitation_email_mismatch: "invite.emailMismatch",
  member_limit: "team.memberLimit",
  plan_required: "planRequired",
  request_not_found: "requests.notFound",
  request_claimed: "requests.claimed",
  request_closed: "requests.closed",
  request_eik_mismatch: "requests.eikMismatch",
  report_not_shareable: "requests.reportNotShareable",
  reason_required: "requests.reasonRequired",
  invalid_transition: "requests.changed",
  invalid_action: "generic",
  share_expiry_invalid: "share.expiryInvalid",
};

export type ErrorKey = string;

export function authErrorKey(error: { code?: string | undefined } | null | undefined): ErrorKey {
  return (error?.code && AUTH_CODES[error.code]) || "generic";
}

export function dbErrorKey(
  error: { message?: string; code?: string } | null | undefined,
): ErrorKey {
  if (!error) return "generic";
  if (error.message && DB_CODES[error.message]) return DB_CODES[error.message]!;
  if (error.message?.includes("at least one active owner")) return "team.lastOwner";
  if (error.code === "42501" || error.message?.includes("row-level security"))
    return "team.notAllowed";
  return "generic";
}

/** Only allows redirects to paths on this site, never to another origin. */
export function safeNextPath(next: unknown, fallback = "/dashboard"): string {
  if (
    typeof next !== "string" ||
    !next.startsWith("/") ||
    next.startsWith("//") ||
    next.includes("\\")
  ) {
    return fallback;
  }
  return next;
}
