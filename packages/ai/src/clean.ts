// Privacy before anything leaves our servers: only the fields the model needs, with account
// numbers, card numbers, long digit runs and e-mail addresses masked (transaction-categorization
// skill, "Privacy"). Amounts are sent as a band, not the exact value.
import Decimal from "decimal.js";

export function cleanDescription(text: string | null): string {
  return (text ?? "")
    .replace(/[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){3,7}(?:\s?[A-Z0-9]{1,4})?/gi, "[IBAN]")
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[email]")
    .replace(/\b\d(?:[ -]?\d){11,18}\b/g, "[card]")
    .replace(/\d{6,}/g, "[number]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);
}

const BANDS = [10, 50, 100, 500, 1_000, 5_000, 10_000, 50_000, 100_000];

/** "100-500" style band in the transaction's currency. */
export function amountBand(amount: string): string {
  const value = new Decimal(amount).abs();
  let lower = 0;
  for (const upper of BANDS) {
    if (value.lessThan(upper)) return `${lower}-${upper}`;
    lower = upper;
  }
  return `${lower}+`;
}
