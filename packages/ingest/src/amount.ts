import Decimal from "decimal.js";
import type { DecimalSep } from "./types";

const NUMBER = /^-?\d+(\.\d+)?$/;
const CURRENCY_TOKENS = /(EUR|BGN|USD|GBP|CHF|RON|лв\.?|евро|€|\$|£)/gi;

/**
 * Reads an amount written the Bulgarian way ("1 234,56") or the English way ("1,234.56").
 * Never uses parseFloat: the result is an exact Decimal, or null when the text is not a number.
 * Accepts a leading "+", a trailing "-", accounting brackets "(12,00)", and currency codes or
 * symbols around the number.
 */
export function parseAmount(value: unknown, decimalSep: DecimalSep): Decimal | null {
  if (typeof value === "number") return Number.isFinite(value) ? new Decimal(value) : null;
  if (typeof value !== "string") return null;
  let s = value.trim();
  if (s === "") return null;
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  // Known currency codes and symbols, spaces of any kind and apostrophes as thousand marks.
  // Other letters make the cell invalid (e.g. a Cyrillic "О" typed instead of a zero).
  s = s.replace(CURRENCY_TOKENS, "").replace(/[\s\u00a0\u202f']/g, "");
  if (s.endsWith("-")) {
    negative = !negative;
    s = s.slice(0, -1);
  }
  if (s.startsWith("+")) s = s.slice(1);
  if (decimalSep === ",") s = s.replace(/\./g, "").replace(",", ".");
  else s = s.replace(/,/g, "");
  if (!NUMBER.test(s)) return null;
  const d = new Decimal(s);
  return negative ? d.negated() : d;
}

/** Guesses the decimal separator from sample amount cells. */
export function guessDecimalSep(samples: readonly string[]): DecimalSep {
  let comma = 0;
  let dot = 0;
  for (const raw of samples) {
    const s = raw.replace(/[\s\u00a0\u202f']/g, "");
    const lastComma = s.lastIndexOf(",");
    const lastDot = s.lastIndexOf(".");
    if (lastComma > lastDot && /,\d{1,2}$/.test(s)) comma++;
    else if (lastDot > lastComma && /\.\d{1,2}$/.test(s)) dot++;
  }
  return dot > comma ? "." : ",";
}
