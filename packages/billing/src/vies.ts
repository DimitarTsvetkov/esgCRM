// EU VAT number check in VIES (the European Commission's VAT Information Exchange System).
// REST service: POST {base}/check-vat-number. With the requester's own VAT number, VIES returns a
// consultation number ("requestIdentifier") that proves the check was made.
// Answers seen 2026-12-13: { valid: boolean, requestDate, requestIdentifier, name, address }.
// Anything else (network error, member state down) is "unavailable": try again later.

export const VIES_BASE_URL = "https://ec.europa.eu/taxation_customs/vies/rest-api";

export interface ViesResult {
  status: "valid" | "invalid" | "unavailable";
  checkedAt: string;
  requestId: string | null;
  name: string | null;
  address: string | null;
  /** VIES error code, e.g. MS_UNAVAILABLE, when status is unavailable. */
  error?: string;
}

/** "DE 123-456 789" / "de123456789" → { country: "DE", number: "123456789" }. Greece is EL. */
export function splitVatNumber(
  value: string,
  fallbackCountry?: string,
): { country: string; number: string } | null {
  const v = value.replace(/[\s.\-/]/g, "").toUpperCase();
  const m = /^([A-Z]{2})([0-9A-Z]{2,13})$/.exec(v);
  if (m) return { country: m[1] === "GR" ? "EL" : m[1]!, number: m[2]! };
  if (fallbackCountry && /^[0-9A-Z]{2,13}$/.test(v)) {
    const c = fallbackCountry.toUpperCase();
    return { country: c === "GR" ? "EL" : c, number: v };
  }
  return null;
}

const clean = (s: unknown) =>
  typeof s === "string" && s.trim() && s.trim() !== "---" ? s.trim() : null;

export async function checkVat(
  vat: { country: string; number: string },
  options: {
    requester?: { country: string; number: string } | null;
    baseUrl?: string | undefined;
    fetch?: typeof fetch;
    timeoutMs?: number;
    now?: () => Date;
  } = {},
): Promise<ViesResult> {
  const f = options.fetch ?? fetch;
  const now = options.now ?? (() => new Date());
  const body: Record<string, string> = { countryCode: vat.country, vatNumber: vat.number };
  if (options.requester) {
    body.requesterMemberStateCode = options.requester.country;
    body.requesterNumber = options.requester.number;
  }
  try {
    const res = await f(`${options.baseUrl ?? VIES_BASE_URL}/check-vat-number`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(options.timeoutMs ?? 15_000),
    });
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok || !data || typeof data.valid !== "boolean") {
      const err = data && Array.isArray(data.errorWrappers) ? data.errorWrappers[0] : null;
      const code = (err as { error?: string } | null)?.error ?? `http_${res.status}`;
      return unavailable(now(), code);
    }
    return {
      status: data.valid ? "valid" : "invalid",
      checkedAt: clean(data.requestDate) ?? now().toISOString(),
      requestId: clean(data.requestIdentifier),
      name: clean(data.name),
      address: clean(data.address),
    };
  } catch (e) {
    return unavailable(now(), e instanceof Error ? e.name : "network");
  }
}

function unavailable(at: Date, error: string): ViesResult {
  return {
    status: "unavailable",
    checkedAt: at.toISOString(),
    requestId: null,
    name: null,
    address: null,
    error,
  };
}
