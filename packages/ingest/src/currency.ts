import Decimal from "decimal.js";

/**
 * The fixed conversion rate of the Bulgarian lev to the euro: 1 EUR = 1.95583 BGN
 * (Council Regulation (EU) 2025/1409, https://eur-lex.europa.eu/eli/reg/2025/1409/oj;
 * Bulgaria adopted the euro on 1 January 2026).
 */
export const BGN_PER_EUR = new Decimal("1.95583");

/** EUR amount for EUR and BGN; null for other currencies (an ECB rate is needed). */
export function toEur(amount: Decimal, currency: string): string | null {
  if (currency === "EUR") return amount.toString();
  if (currency === "BGN") return amount.div(BGN_PER_EUR).toDecimalPlaces(6).toString();
  return null;
}

const ALIASES: Record<string, string> = {
  ЛВ: "BGN",
  "ЛВ.": "BGN",
  BGL: "BGN",
  ЕВРО: "EUR",
  "€": "EUR",
  $: "USD",
  "£": "GBP",
};

/** "лв." → "BGN", "eur" → "EUR"; null when it is not a 3-letter code. */
export function normalizeCurrency(value: string | null): string | null {
  if (!value) return null;
  const s = value.trim().toUpperCase();
  const code = ALIASES[s] ?? s;
  return /^[A-Z]{3}$/.test(code) ? code : null;
}
