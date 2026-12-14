// Pure helpers for share links (step 2.5), so they can be unit tested.

/** How long a new link stays open, in days. The database caps it at the passport's validity. */
export const EXPIRY_DAYS = [7, 30, 90, 365] as const;
export type ExpiryDays = (typeof EXPIRY_DAYS)[number];
export const DEFAULT_EXPIRY: ExpiryDays = 30;

export const isExpiryDays = (v: unknown): v is ExpiryDays =>
  (EXPIRY_DAYS as readonly unknown[]).includes(v);

export const isShareToken = (v: unknown): v is string =>
  typeof v === "string" && /^[0-9a-f]{64}$/.test(v);

export type LinkState = "active" | "expired" | "revoked";

export function linkState(
  link: { revokedAt: string | null; expiresAt: string },
  now: Date = new Date(),
): LinkState {
  if (link.revokedAt) return "revoked";
  return new Date(link.expiresAt).getTime() <= now.getTime() ? "expired" : "active";
}

/** The address the company sends; it opens without an account. */
export function shareUrl(origin: string, locale: string, token: string): string {
  return `${origin.replace(/\/$/, "")}/${locale}/s/${token}`;
}

/** Expiry time for a link made now, `days` from now. */
export function expiryFrom(now: Date, days: ExpiryDays): Date {
  return new Date(now.getTime() + days * 86_400_000);
}
