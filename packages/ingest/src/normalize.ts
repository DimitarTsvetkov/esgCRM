// Normalising names and text so the same counterparty and the same row compare equal.

const LEGAL_FORMS = [
  "ЕООД",
  "ООД",
  "ЕАД",
  "АД",
  "ЕТ",
  "КД",
  "СД",
  "КДА",
  "ЮЛНЦ",
  "EOOD",
  "OOD",
  "EAD",
  "AD",
  "ET",
  "LTD",
  "LIMITED",
  "GMBH",
  "SRL",
  "SA",
  "AG",
  "BV",
  "LLC",
  "INC",
  "PLC",
];
const LEGAL_RE = new RegExp(`(^|\\s)(${LEGAL_FORMS.join("|")})(?=\\s|$)`, "gu");

/** "„Шел България“ ЕАД" → "ШЕЛ БЪЛГАРИЯ". Used to match the same company across rows. */
export function normalizeCounterparty(name: string | null): string | null {
  if (!name) return null;
  const s = name
    .toLocaleUpperCase("bg")
    .replace(/[„“”"'«»`.,()]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(LEGAL_RE, " ")
    .replace(/\s+/g, " ")
    .trim();
  return s === "" ? null : s;
}

/** Lower case, single spaces: the description as used in the duplicate check. */
export function normalizeText(text: string | null): string {
  return (text ?? "").toLocaleLowerCase("bg").replace(/\s+/g, " ").trim();
}

/** Collapses whitespace and drops empty strings. */
export function cleanCell(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const s = String(value).replace(/\s+/g, " ").trim();
  return s === "" ? null : s;
}

/** An IBAN without spaces, upper case, if it looks like one. */
export function cleanIban(value: unknown): string | null {
  const s = cleanCell(value)?.replace(/\s/g, "").toUpperCase() ?? null;
  return s && /^[A-Z]{2}\d{2}[A-Z0-9]{8,30}$/.test(s) ? s : null;
}
